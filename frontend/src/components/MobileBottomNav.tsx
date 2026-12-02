import React from 'react';
import { Compass, Flame, History, Home, Library } from 'lucide-react';
import type { NavView } from '../types/music';

interface MobileBottomNavProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  hasSyncedYtm: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  onNavigate,
  hasSyncedYtm,
}) => {
  const tabs: Array<{
    id: NavView['type'];
    label: string;
    icon: React.ReactNode;
    isActive: boolean;
  }> = [
    {
      id: 'home',
      label: 'Home',
      icon: <Home className="h-5 w-5" />,
      isActive: activeView.type === 'home',
    },
    {
      id: 'explore',
      label: 'Explore',
      icon: <Compass className="h-5 w-5" />,
      isActive: activeView.type === 'explore' || activeView.type === 'search',
    },
    {
      id: 'trending',
      label: 'Trending',
      icon: <Flame className="h-5 w-5" />,
      isActive: activeView.type === 'trending',
    },
    {
      id: 'library',
      label: 'Library',
      icon: <Library className="h-5 w-5" />,
      isActive:
        activeView.type === 'library' ||
        activeView.type === 'likes' ||
        activeView.type === 'playlist',
    },
    {
      id: 'history',
      label: 'History',
      icon: <History className="h-5 w-5" />,
      isActive: activeView.type === 'history',
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.1] bg-[#0b0b10]/90 backdrop-blur-2xl"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="grid grid-cols-5 h-14 px-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onNavigate({ type: tab.id } as NavView)}
            className={`relative flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
              tab.isActive ? 'text-[#FAFAFA]' : 'text-[#A1A1AA] active:text-white'
            }`}
          >
            <div className="relative">
              {tab.icon}
              {tab.id === 'library' && hasSyncedYtm && (
                <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0b0b10]" />
              )}
            </div>
            <span
              className={`text-[10px] tracking-tight ${
                tab.isActive ? 'font-semibold text-[#FAFAFA]' : 'font-medium text-[#A1A1AA]'
              }`}
            >
              {tab.label}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
};
