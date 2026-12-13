import { Suspense, lazy } from "react";
import { MotionConfig } from "framer-motion";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { LanguageProvider } from "@/i18n/LanguageContext";
import ErrorBoundary from "@/components/ErrorBoundary";
import ProtectedRoute from "@/components/ProtectedRoute";
import SeoHead from "@/components/SeoHead";
import Index from "./pages/Index";
import Onboarding from "./pages/Onboarding";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Scanner from "./pages/Scanner";
import EnhancementLab from "./pages/EnhancementLab";
import Results from "./pages/Results";
import Research from "./pages/Research";
import Library from "./pages/Library";
import History from "./pages/History";
import Settings from "./pages/Settings";
import SiteProfile from "./pages/SiteProfile";
import Wallet from "./pages/Wallet";
import NotFound from "./pages/NotFound";
import { AssistantProvider } from "@/contexts/AssistantContext";

const CompareLab = lazy(() => import("./pages/CompareLab"));
const MapPage = lazy(() => import("./pages/MapPage"));
const FieldExplorer = lazy(() => import("./pages/FieldExplorer"));
const PassportPage = lazy(() => import("./pages/PassportPage"));
const AssistantPage = lazy(() => import("./pages/AssistantPage"));
const CommunityPage = lazy(() => import("./pages/CommunityPage"));
const CommunityProfilePage = lazy(() => import("./pages/CommunityProfilePage"));
const GroupDetailPage = lazy(() => import("./pages/GroupDetailPage"));
const LegalPage = lazy(() => import("./pages/LegalPage"));
const LaunchReadinessPage = lazy(() => import("./pages/LaunchReadinessPage"));
const SubscriptionsPage = lazy(() => import("./pages/SubscriptionsPage"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"));
const PaymentSuccessPage = lazy(() => import("./pages/PaymentSuccessPage"));
const PaymentCancelPage = lazy(() => import("./pages/PaymentCancelPage"));
const MySubscriptionPage = lazy(() => import("./pages/MySubscriptionPage"));
const CreditsPage = lazy(() => import("./pages/CreditsPage"));
const AdminBillingPage = lazy(() => import("./pages/AdminBillingPage"));

const queryClient = new QueryClient();

const RouteFallback = () => (
  <div className="min-h-screen bg-[#0B0908] flex items-center justify-center text-xs font-mono text-[#FFD36B]">
    Loading module...
  </div>
);

const App = () => (
  <ErrorBoundary>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <LanguageProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <SeoHead />
              <AuthProvider>
                <AssistantProvider>
                  <Suspense fallback={<RouteFallback />}>
                    <Routes>
                      <Route path="/" element={<Index />} />
                      <Route path="/onboarding" element={<Onboarding />} />
                      <Route path="/login" element={<Login />} />
                      <Route path="/reset-password" element={<ResetPassword />} />

                      {/* Public Legal & Governance Routes */}
                      <Route path="/legal" element={<LegalPage />} />
                      <Route path="/legal/:docSlug" element={<LegalPage />} />
                      <Route path="/privacy" element={<LegalPage />} />
                      <Route path="/terms" element={<LegalPage />} />

                      {/* Protected Researcher & Admin Workspaces */}
                      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                      <Route path="/scanner" element={<ProtectedRoute><Scanner /></ProtectedRoute>} />
                      <Route path="/enhance" element={<ProtectedRoute><EnhancementLab /></ProtectedRoute>} />
                      <Route path="/results" element={<ProtectedRoute><Results /></ProtectedRoute>} />
                      <Route path="/compare" element={<ProtectedRoute><CompareLab /></ProtectedRoute>} />
                      <Route path="/research" element={<ProtectedRoute><Research /></ProtectedRoute>} />
                      <Route path="/library" element={<ProtectedRoute><Library /></ProtectedRoute>} />
                      <Route path="/history" element={<ProtectedRoute><History /></ProtectedRoute>} />
                      <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                      <Route path="/map" element={<ProtectedRoute><MapPage /></ProtectedRoute>} />
                      <Route path="/field-explorer" element={<ProtectedRoute><FieldExplorer /></ProtectedRoute>} />
                      <Route path="/sites/:siteSlug" element={<ProtectedRoute><SiteProfile /></ProtectedRoute>} />
                      <Route path="/passport" element={<ProtectedRoute><PassportPage /></ProtectedRoute>} />
                      <Route path="/passport/:sourceKind/:recordId" element={<ProtectedRoute><PassportPage /></ProtectedRoute>} />
                      <Route path="/wallet" element={<ProtectedRoute><Wallet /></ProtectedRoute>} />
                      <Route path="/subscriptions" element={<ProtectedRoute><SubscriptionsPage /></ProtectedRoute>} />
                      <Route path="/checkout" element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
                      <Route path="/payments/success" element={<ProtectedRoute><PaymentSuccessPage /></ProtectedRoute>} />
                      <Route path="/payments/cancel" element={<ProtectedRoute><PaymentCancelPage /></ProtectedRoute>} />
                      <Route path="/my-subscription" element={<ProtectedRoute><MySubscriptionPage /></ProtectedRoute>} />
                      <Route path="/credits" element={<ProtectedRoute><CreditsPage /></ProtectedRoute>} />
                      <Route path="/assistant" element={<ProtectedRoute><AssistantPage /></ProtectedRoute>} />
                      <Route path="/community" element={<ProtectedRoute><CommunityPage /></ProtectedRoute>} />
                      <Route path="/community/profile/:userId" element={<ProtectedRoute><CommunityProfilePage /></ProtectedRoute>} />
                      <Route path="/community/groups/:groupId" element={<ProtectedRoute><GroupDetailPage /></ProtectedRoute>} />
                      <Route path="/admin/launch" element={<ProtectedRoute><LaunchReadinessPage /></ProtectedRoute>} />
                      <Route path="/admin/billing" element={<ProtectedRoute><AdminBillingPage /></ProtectedRoute>} />
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </AssistantProvider>
              </AuthProvider>
            </BrowserRouter>
          </LanguageProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </MotionConfig>
  </ErrorBoundary>
);

export default App;
