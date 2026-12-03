import React from "react";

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
}) => (
  <div className={`min-h-screen ${className || "bz-public"}`}>
    <div
      className={["mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8", contentClassName]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  </div>
);

export default PublicLayout;
