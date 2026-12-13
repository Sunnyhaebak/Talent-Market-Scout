import React from "react";

export type AppTab = "workbench" | "samples" | "architecture";

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onNewRun: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onNewRun,
}) => {
  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: "workbench", label: "Workbench" },
    { id: "samples", label: "Sample Runs" },
    { id: "architecture", label: "Graph Architecture" },
  ];

  const renderNavButtons = (variant: "desktop" | "mobile") =>
    navItems.map((item) => {
      const isActive = activeTab === item.id;
      const sizeClass =
        variant === "desktop"
          ? "py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#372992]"
          : "py-2.5 text-xs";
      return (
        <button
          key={`${variant}-${item.id}`}
          type="button"
          onClick={() => onSelectTab(item.id)}
          className={`${sizeClass} font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
            isActive
              ? "border-[#312480] text-[#1E174E]"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {item.label}
        </button>
      );
    });

  return (
    <header className="md:sticky md:top-0 z-20 bg-white border-b border-slate-200/90">
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
        <a
          href="#workbench"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab("workbench");
          }}
          className="text-base md:text-lg font-bold tracking-tight text-[#1E174E] whitespace-nowrap shrink-0 font-display"
        >
          Talent Market Scout
        </a>

        <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-6">
          {renderNavButtons("desktop")}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewRun}
            className="px-3.5 md:px-4 py-2 text-xs md:text-sm font-medium text-white bg-[#312480] hover:bg-[#251A63] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#372992] focus-visible:ring-offset-2"
          >
            New Scout Run
          </button>
        </div>
      </div>

      {/* Mobile navigation strip below header (visible only < 768px) */}
      <nav
        aria-label="Mobile Navigation"
        className="flex md:hidden items-center gap-5 px-4 border-t border-slate-100 overflow-x-auto"
      >
        {renderNavButtons("mobile")}
      </nav>
    </header>
  );
};
