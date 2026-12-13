import { SITE_PROFILES, type SiteProfileRecord } from "@/data/algeriaAtlasData";
import { extractLexiconMatchesForText } from "@/data/epigraphicLexicon";
import type { FieldRecord, ScanRecord } from "./firestoreStore";
import type { CommunityPostRecord } from "./phase7Store";

export function findSiteProfileByAnyName(nameOrSlug: string): SiteProfileRecord | null {
  const low = nameOrSlug.trim().toLowerCase();
  if (!low) return null;
  return (
    SITE_PROFILES.find(
      (sp) =>
        sp.slug.toLowerCase() === low ||
        sp.nameEn.toLowerCase() === low ||
        sp.name.toLowerCase() === low ||
        sp.ancientNames.some((an) => an.toLowerCase() === low),
    ) ?? null
  );
}

export interface LocalRagSnippet {
  sourceType: "user_scan" | "local_corpus" | "site_profile" | "community_post";
  title: string;
  citation: string;
  excerpt: string;
  url?: string;
  verificationStatus: "verified" | "partial" | "needs_verification";
}

function tokenizeQuery(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 2),
    ),
  );
}

function scoreMatch(haystack: string, tokens: string[]): number {
  const low = haystack.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (low.includes(tok)) score += 1;
  }
  return score;
}

export function retrieveLocalRagSnippets(params: {
  queryText: string;
  activeContext?: Record<string, unknown> | null;
  scans?: ScanRecord[];
  fieldRecords?: FieldRecord[];
  communityPosts?: CommunityPostRecord[];
  enableLocalRag?: boolean;
  enableCommunityRag?: boolean;
}): LocalRagSnippet[] {
  const {
    queryText,
    activeContext,
    scans = [],
    fieldRecords = [],
    communityPosts = [],
    enableLocalRag = true,
    enableCommunityRag = true,
  } = params;

  const combinedText = [
    queryText,
    typeof activeContext?.transcription === "string" ? activeContext.transcription : "",
    typeof activeContext?.site === "string" ? activeContext.site : "",
    typeof activeContext?.title === "string" ? activeContext.title : "",
  ]
    .filter(Boolean)
    .join(" ");

  const tokens = tokenizeQuery(combinedText);
  const scored: Array<{ score: number; snippet: LocalRagSnippet }> = [];

  if (enableLocalRag) {
    // 1. User's own authorized scans
    for (const sc of scans.slice(0, 40)) {
      const text = [
        sc.fragment_id,
        sc.title,
        sc.site,
        sc.region,
        sc.script_type,
        sc.manual_transcription,
        sc.analysis?.ocrOriginalText,
        sc.analysis?.expanded?.content,
        sc.analysis?.translation?.ar,
        sc.analysis?.translation?.en,
        sc.notes,
      ]
        .filter(Boolean)
        .join(" ");
      const s = scoreMatch(text, tokens);
      if (s > 0 || sc.id === activeContext?.scanId) {
        scored.push({
          score: sc.id === activeContext?.scanId ? s + 50 : s + 3,
          snippet: {
            sourceType: "user_scan",
            title: `${sc.fragment_id || sc.title || "Saved Scan"} (${sc.site || "Algeria"})`,
            citation: `Personal Archive · ${sc.fragment_id || sc.id.slice(0, 8)}`,
            excerpt: (sc.manual_transcription || sc.analysis?.ocrOriginalText || sc.notes || "").slice(0, 320),
            url: `/passport/scan/${sc.id}`,
            verificationStatus: sc.source_reliability === "high" ? "verified" : "partial",
          },
        });
      }
    }

    // 2. Authorized/public field records
    for (const fr of fieldRecords.slice(0, 30)) {
      const text = [fr.title, fr.siteName, fr.region, fr.civilization, fr.scriptType, fr.extractedTextHint, fr.description]
        .filter(Boolean)
        .join(" ");
      const s = scoreMatch(text, tokens);
      if (s > 0) {
        scored.push({
          score: s + 2,
          snippet: {
            sourceType: "user_scan",
            title: `${fr.title} (${fr.siteName || fr.region || "Field"})`,
            citation: `Field Documentation · ${fr.digitalPassportId || fr.id.slice(0, 8)}`,
            excerpt: [fr.extractedTextHint, fr.description].filter(Boolean).join(" — ").slice(0, 280),
            url: `/passport/field_record/${fr.id}`,
            verificationStatus:
              fr.verificationLabel === "verified_scholarly_match" ||
              fr.verificationLabel === "accepted_field_discovery"
                ? "verified"
                : "needs_verification",
          },
        });
      }
    }

    // 3. Curated Algerian Archaeological Site Profiles & Bibliographies
    for (const sp of SITE_PROFILES) {
      const haystack = [
        sp.name,
        sp.nameEn,
        sp.wilaya,
        sp.ancientNames.join(" "),
        sp.historyAr,
        sp.historyEn,
        sp.historyFr,
        sp.scholarlyReferences.map((r) => `${r.title} ${r.citation}`).join(" "),
      ].join(" ");
      const s = scoreMatch(haystack, tokens);
      if (s > 0) {
        scored.push({
          score: s + 4,
          snippet: {
            sourceType: "site_profile",
            title: `${sp.name} / ${sp.nameEn} (${sp.wilaya})`,
            citation: sp.scholarlyReferences.map((r) => r.citation).slice(0, 2).join(" ; ") || `Algeria Atlas · ${sp.slug}`,
            excerpt: `${sp.historyEn.slice(0, 200)} | Scripts: ${sp.scripts.join(", ")}`,
            url: `/sites/${sp.slug}`,
            verificationStatus: "verified",
          },
        });
      }
    }

    // 4. Scholarly Epigraphic Lexicon matches
    const lexMatches = extractLexiconMatchesForText(combinedText);
    for (const lx of lexMatches.slice(0, 5)) {
      scored.push({
        score: 20,
        snippet: {
          sourceType: "local_corpus",
          title: `Epigraphic Siglum: ${lx.term}`,
          citation: lx.scholarlySource,
          excerpt: `Expansions: ${lx.possibleExpansions.join(" | ")}. ${lx.meanings.en}`,
          verificationStatus: "verified",
        },
      });
    }
  }

  // 5. Published Scientific Community records
  if (enableCommunityRag) {
    for (const post of communityPosts.filter((p) => p.status === "published" && !p.groupId).slice(0, 40)) {
      const haystack = `${post.title} ${post.body} ${post.epigraphicExcerpt || ""} ${post.tags.join(" ")}`;
      const s = scoreMatch(haystack, tokens);
      if (s > 0) {
        scored.push({
          score: s + 1,
          snippet: {
            sourceType: "community_post",
            title: post.title,
            citation: `Community Study by ${post.authorName}`,
            excerpt: [post.epigraphicExcerpt, post.body].filter(Boolean).join(" — ").slice(0, 260),
            url: `/community?post=${post.id}`,
            verificationStatus: post.authorVerifiedSnapshot ? "partial" : "needs_verification",
          },
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 10).map((x) => x.snippet);
}
