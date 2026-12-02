import React from 'react';
import {
  Compass,
  Flame,
  Heart,
  History,
  Home,
  Library,
  ListMusic,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { AuthStatus, NavView, PlaylistSummary } from '../types/music';
import { Logo } from './Logo';

interface SidebarProps {
  activeView: NavView;
  playlists: PlaylistSummary[];
  likedCount: number;
  authStatus: AuthStatus;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: NavView) => void;
  onFocusSearch: () => void;
  onOpenNewPlaylist: () => void;
  onDeletePlaylist: (playlistId: number) => void;
  onOpenYtmLogin: () => void;
  onLogoutYtm: () => void;
  onSyncYtmLikes: () => void;
  onSyncYtmPlaylists: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  playlists,
  likedCount,
  authStatus,
  isOpenMobile,
  onCloseMobile,
  onNavigate,
  onFocusSearch,
  onOpenNewPlaylist,
  onDeletePlaylist,
  onOpenYtmLogin,
  onLogoutYtm,
  onSyncYtmLikes,
  onSyncYtmPlaylists,
}) => {
  const navItems: Array<{
    id: NavView['type'];
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'home', label: 'Home', icon: <Home className="h-4 w-4" /> },
    { id: 'explore', label: 'Explore', icon: <Compass className="h-4 w-4" /> },
    { id: 'trending', label: 'Trending', icon: <Flame className="h-4 w-4" /> },
    { id: 'library', label: 'Library', icon: <Library className="h-4 w-4" /> },
    {
      id: 'likes',
      label: 'Liked Songs',
      icon: <Heart className="h-4 w-4" />,
      badge: likedCount > 0 ? likedCount : undefined,
    },
    { id: 'history', label: 'History', icon: <History className="h-4 w-4" /> },
  ];

  const handleNav = (view: NavView) => {
    onNavigate(view);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="angled-left-wrapper h-full w-[min(285px,85vw)] lg:w-full">
      <aside className="angled-left-card hud-text-shadow flex h-full w-full flex-col rounded-2xl p-3">
        {/* Header / Logo */}
        <div className="flex items-center justify-between px-1 pt-0.5 pb-3">
          <button
            type="button"
            onClick={() => handleNav({ type: 'home' })}
            className="text-left cursor-pointer"
          >
            <Logo />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Search Trigger */}
        <button
          type="button"
          onClick={() => {
            onFocusSearch();
            onCloseMobile();
          }}
          className="mb-3 flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:bg-white/[0.07] hover:text-white transition cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Search...</span>
          </span>
          <kbd className="font-mono-tabular shrink-0 rounded-md bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 text-[10px] text-[#A1A1AA]">
            Ctrl K
          </kbd>
        </button>

        {/* Main Navigation */}
        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const isCurrent = activeView.type === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav({ type: item.id } as NavView)}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-[13px] font-medium transition cursor-pointer ${
                  isCurrent
                    ? 'bg-white/[0.1] text-[#FAFAFA] border border-white/[0.1]'
                    : 'text-[#A1A1AA] border border-transparent hover:bg-white/[0.05] hover:text-[#FAFAFA]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono-tabular rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] text-[#A1A1AA]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Your Library */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-white/[0.08] pt-3.5">
          <div className="flex items-center justify-between px-1.5 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
              Playlists
            </span>
            <button
              type="button"
              onClick={onOpenNewPlaylist}
              title="New Playlist"
              className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] border border-white/[0.08] px-2 py-1 text-[11px] font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>New</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
            {playlists.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.08] px-3 py-4 text-center">
                <p className="text-xs text-[#A1A1AA]">No playlists yet</p>
                <button
                  type="button"
                  onClick={onOpenNewPlaylist}
                  className="mt-2 text-xs font-medium text-[#FAFAFA] underline decoration-white/30 underline-offset-4 hover:decoration-white cursor-pointer"
                >
                  + New Playlist
                </button>
              </div>
            ) : (
              playlists.map((pl) => {
                const isSelected =
                  activeView.type === 'playlist' && activeView.playlistId === pl.id;
                return (
                  <div
                    key={pl.id}
                    onClick={() => handleNav({ type: 'playlist', playlistId: pl.id })}
                    className={`group flex items-center justify-between rounded-xl px-2 py-1.5 transition cursor-pointer border ${
                      isSelected
                        ? 'bg-white/[0.1] border-white/[0.12] text-[#FAFAFA]'
                        : 'border-transparent text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center">
                        {pl.coverThumbnail ? (
                          <img
                            src={pl.coverThumbnail}
                            alt={pl.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ListMusic className="h-3.5 w-3.5 text-[#A1A1AA]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-inherit">
                            {pl.name}
                          </span>
                          {pl.ytmPlaylistId && (
                            <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.2 text-[9px] font-semibold text-emerald-300">
                              YTM
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-[#A1A1AA]/75">
                          {pl.trackCount} {pl.trackCount === 1 ? 'track' : 'tracks'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Delete playlist"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePlaylist(pl.id);
                      }}
                      className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 rounded-md p-1 text-[#A1A1AA] hover:text-rose-400 hover:bg-white/[0.08] transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* YouTube Music Account & Multi-Device Install Card */}
        <div className="mt-3 border-t border-white/[0.08] pt-3 space-y-2">
          {authStatus.authenticated && authStatus.account ? (
            <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5 space-y-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full bg-white/[0.08] border border-white/[0.12] flex items-center justify-center">
                  {authStatus.account.accountPhotoUrl ? (
                    <img
                      src={authStatus.account.accountPhotoUrl}
                      alt={authStatus.account.accountName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                    {authStatus.account.accountName}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    <span className="truncate">
                      {authStatus.account.channelHandle || 'YTM Synced'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogoutYtm}
                  title="Disconnect YouTube Music"
                  className="inline-flex items-center justify-center rounded-lg bg-white/[0.04] border border-white/[0.08] p-1.5 text-[#A1A1AA] hover:text-rose-400 hover:bg-white/[0.08] transition cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onSyncYtmLikes}
                  title="Sync Liked Songs from YouTube Music"
                  className="flex items-center justify-center gap-1 rounded-lg bg-white/[0.06] border border-white/[0.08] px-2 py-1.5 text-[10px] font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  <span>Sync Likes</span>
                </button>
                <button
                  type="button"
                  onClick={onSyncYtmPlaylists}
                  title="Sync Playlists from YouTube Music"
                  className="flex items-center justify-center gap-1 rounded-lg bg-white/[0.06] border border-white/[0.08] px-2 py-1.5 text-[10px] font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
                >
                  <ListMusic className="h-2.5 w-2.5" />
                  <span>Sync Lists</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenYtmLogin();
                onCloseMobile();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/[0.06] border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5 text-emerald-400" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );

  return (
    <>
      {/* Desktop Left Angled Glass Card (lg+) */}
      <div className="hidden lg:block h-full w-full">{sidebarContent}</div>

      {/* Tablet Portrait Slim Navigation Rail (md to lg) */}
      <aside className="hidden md:flex lg:hidden h-full w-[64px] flex-col items-center justify-between rounded-2xl glass-surface py-3 px-1.5">
        <div className="flex flex-col items-center gap-2 w-full">
          <button
            type="button"
            onClick={() => handleNav({ type: 'home' })}
            title="MONOFLOW Home"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] border border-white/[0.12] font-extrabold text-xs tracking-tighter text-[#FAFAFA] cursor-pointer"
          >
            MF
          </button>

          <div className="my-1 h-px w-8 bg-white/[0.08]" />

          {navItems.map((item) => {
            const isCurrent = activeView.type === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => handleNav({ type: item.id } as NavView)}
                className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition cursor-pointer ${
                  isCurrent
                    ? 'bg-white/[0.14] text-[#FAFAFA] border border-white/[0.15]'
                    : 'text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2 w-full">
          <button
            type="button"
            title="New Playlist"
            onClick={onOpenNewPlaylist}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] border border-white/[0.1] text-[#FAFAFA] hover:bg-white/[0.12] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            title={
              authStatus.authenticated
                ? `Connected: ${authStatus.account?.accountName}`
                : 'Connect YouTube Music'
            }
            onClick={() =>
              authStatus.authenticated ? handleNav({ type: 'library' }) : onOpenYtmLogin()
            }
            className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-white/[0.08] border border-white/[0.14] cursor-pointer"
          >
            {authStatus.authenticated && authStatus.account?.accountPhotoUrl ? (
              <img
                src={authStatus.account.accountPhotoUrl}
                alt={authStatus.account.accountName}
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-4 w-4 text-[#A1A1AA]" />
            )}
            {authStatus.authenticated && (
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#09090B]" />
            )}
          </button>
        </div>
      </aside>

      {/* Slide-Over Drawer for Mobile & Tablet */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-black/70 backdrop-blur-sm p-2.5 sm:p-3"
          style={{
            paddingTop: 'max(0.625rem, env(safe-area-inset-top))',
            paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))',
          }}
          onClick={onCloseMobile}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
