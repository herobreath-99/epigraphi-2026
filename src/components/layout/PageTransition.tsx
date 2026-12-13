import type { ReactNode } from "react";
import { motion } from "framer-motion";

export const LUXURY_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface PageTransitionProps {
  children: ReactNode;
  routeKey: string;
}

export const PageTransition = ({ children, routeKey }: PageTransitionProps) => (
  <motion.div
    key={routeKey}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.22, ease: LUXURY_EASE }}
    className="w-full"
  >
    {children}
  </motion.div>
);

export const SectionFadeIn = ({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.24, delay, ease: LUXURY_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);
