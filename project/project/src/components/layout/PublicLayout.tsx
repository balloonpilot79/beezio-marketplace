import React from "react";
import { useLocation } from "react-router-dom";
import "../../styles/beezio-discovery.css";

interface PublicLayoutProps {
  children: React.ReactNode;
  onOpenAuthModal?: (config: {
    isOpen: boolean;
    mode: "login" | "register";
  }) => void;
  className?: string;
  contentClassName?: string;
}

// The application provides the single main landmark and shared footer.
const PublicLayout: React.FC<PublicLayoutProps> = ({
  children,
  className,
  contentClassName,
}) => {
  const { pathname } = useLocation();
  const publicDiscovery = /^\/(stores|deals|national-deals|homes|real-estate|cars|vehicles|events|things-to-do|local-plan)(?:\/|$)/.test(pathname);
  return (
  <div className={`min-h-screen ${className || "bz-public"}${publicDiscovery ? " main-street-public" : ""}`}>
    <div
      className={["mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8", contentClassName]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  </div>
);
};

export default PublicLayout;
