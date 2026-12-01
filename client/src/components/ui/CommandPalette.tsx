import { useState, useEffect, useRef, useCallback } from 'react';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from 'cmdk';
import { Search, Zap, BookOpen, Megaphone, Settings, HelpCircle, Keyboard, ArrowRight, Home, Users, FileText, Clock, Calendar, LogOut, Moon, Sun, Palette, Bell, Shield, Database, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useDashboardTheme from '../../hooks/useDashboardTheme';

interface CommandItem {
  label: string;
  description?: string;
  shortcut?: string;
  icon?: React.ReactNode;
  action: () => void;
  keywords?: string[];
}

/**
 * Command Palette (⌘K / Ctrl+K)
 *
 * Renders as a centered modal overlay with backdrop when open.
 * Never renders inline — conditionally mounted via `isOpen`.
 */
export const CommandPalette = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState<'light' | 'dark' | 'system'>('system');
  const { user, logout } = useAuth();
  const { theme, toggleTheme, setTheme } = useDashboardTheme();
  const inputRef = useRef<HTMLInputElement>(null);

  // Close palette on Escape / open on ⌘K + Ctrl+K
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      setIsOpen(true);
    }
    if (e.key === 'Escape') {
      setIsOpen(false);
    }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const commands: CommandItem[] = [
    // Navigation
    { label: 'Dashboard', description: 'Go to main dashboard', shortcut: '⌘ 1', icon: <Home className="w-4 h-4" />, action: () => window.location.href = '/dashboard', keywords: ['home', 'main', 'overview'] },
    { label: 'New Announcement', description: 'Create a new broadcast', shortcut: '⌘ N', icon: <Megaphone className="w-4 h-4" />, action: () => window.location.href = '/announcement/new', keywords: ['create', 'broadcast', 'notice', 'send'] },
    { label: 'All Announcements', description: 'View announcement history', shortcut: '⌘ 2', icon: <FileText className="w-4 h-4" />, action: () => window.location.href = '/dashboard', keywords: ['history', 'list', 'view'] },
    { label: 'Courses', description: 'Manage courses', shortcut: '⌘ 3', icon: <BookOpen className="w-4 h-4" />, action: () => window.location.href = '/courses', keywords: ['class', 'subject', 'manage'] },
    { label: 'Students', description: 'Manage student roster', icon: <Users className="w-4 h-4" />, action: () => window.location.href = '/students', keywords: ['roster', 'people', 'class list'] },
    { label: 'Routines', description: 'Manage class routines', icon: <Calendar className="w-4 h-4" />, action: () => window.location.href = '/routines', keywords: ['schedule', 'timetable'] },
    { label: 'Exam Routines', description: 'Manage exam schedules', icon: <Clock className="w-4 h-4" />, action: () => window.location.href = '/exam-routines', keywords: ['exam', 'test', 'schedule'] },
    { label: 'Platforms', description: 'Manage WhatsApp/Telegram', icon: <Zap className="w-4 h-4" />, action: () => window.location.href = '/platforms', keywords: ['whatsapp', 'telegram', 'messenger', 'connect'] },
    { label: 'Files', description: 'Manage attachments', icon: <FileText className="w-4 h-4" />, action: () => window.location.href = '/files', keywords: ['upload', 'attachment', 'media'] },
    { label: 'Attendance', description: 'Track attendance', icon: <Users className="w-4 h-4" />, action: () => window.location.href = '/attendance', keywords: ['present', 'absent', 'roll call'] },
    { label: 'Logs', description: 'View delivery logs', icon: <Database className="w-4 h-4" />, action: () => window.location.href = '/logs', keywords: ['delivery', 'status', 'history', 'debug'] },

    // Actions
    { label: 'Broadcast Status', description: 'Check real-time delivery', icon: <Wifi className="w-4 h-4" />, action: () => window.location.href = '/dashboard', keywords: ['realtime', 'live', 'status'] },
    { label: 'Offline Drafts', description: 'View unsynced drafts', icon: <WifiOff className="w-4 h-4" />, action: () => window.location.href = '/dashboard', keywords: ['offline', 'draft', 'sync'] },

    // Settings
    { label: 'Profile', description: 'Edit your profile', icon: <Settings className="w-4 h-4" />, action: () => window.location.href = '/profile', keywords: ['account', 'settings', 'preferences'] },
    { label: 'Theme: Light', description: 'Switch to light mode', icon: <Sun className="w-4 h-4" />, action: () => { setTheme('light'); setIsOpen(false); }, keywords: ['light', 'day', 'bright'] },
    { label: 'Theme: Dark', description: 'Switch to dark mode', icon: <Moon className="w-4 h-4" />, action: () => { setTheme('dark'); setIsOpen(false); }, keywords: ['dark', 'night', 'dim'] },
    { label: 'Theme: System', description: 'Follow system preference', icon: <Palette className="w-4 h-4" />, action: () => { setTheme('system'); setIsOpen(false); }, keywords: ['auto', 'system', 'default'] },
    { label: 'Notifications', description: 'Manage notification settings', icon: <Bell className="w-4 h-4" />, action: () => window.location.href = '/profile', keywords: ['alerts', 'toast', 'push'] },
    { label: 'Keyboard Shortcuts', description: 'View all shortcuts', shortcut: '⌘ /', icon: <Keyboard className="w-4 h-4" />, action: () => { setIsOpen(false); showShortcuts(); }, keywords: ['help', 'keys', 'hotkeys'] },

    // Admin only
    ...(user?.role === 'admin' ? [
      { label: 'Admin: Users', description: 'Manage user accounts', icon: <Shield className="w-4 h-4" />, action: () => window.location.href = '/admin/users', keywords: ['admin', 'users', 'manage', 'accounts'] },
    ] : []),

    // Auth
    { label: 'Logout', description: 'Sign out of your account', icon: <LogOut className="w-4 h-4" />, action: () => { logout(); setIsOpen(false); }, keywords: ['sign out', 'exit', 'quit'] },
  ];

  const showShortcuts = () => {
    alert(`Keyboard Shortcuts:
⌘ K / Ctrl+K    Open Command Palette
⌘ N             New Announcement
⌘ 1             Dashboard
⌘ 2             Announcements
⌘ 3             Courses
⌘ /             Show Shortcuts
Esc             Close Modal/Drawer
Tab             Next Field
Shift+Tab       Previous Field
Enter           Submit/Confirm`);
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      setIsOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/60 backdrop-blur-sm transition-opacity duration-200"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <Command open={isOpen} onOpenChange={setIsOpen}>
        <CommandInput
          ref={inputRef}
          placeholder="Type a command or search..."
          className="w-full"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsOpen(false);
          }}
        />
        <CommandList className="max-h-[60vh] w-full max-w-2xl">
          <CommandEmpty className="py-6 text-center text-ink-mute">
            No commands found.
          </CommandEmpty>
          <CommandGroup>
            {commands.map((cmd, index) => (
              <CommandItem
                key={index}
                onSelect={() => {
                  cmd.action();
                  setIsOpen(false);
                }}
                className="relative flex items-center gap-3 px-3 py-3 transition-colors hover:bg-accent/50 focus:bg-accent/50 focus:text-accent-foreground border-l-2 border-transparent hover:border-accent"
              >
                <span className="flex items-center justify-center w-6 h-6 text-ink-mute">
                  {cmd.icon}
                </span>
                <div className="flex-1 text-left min-w-0">
                  <div className="font-medium text-sm text-ink">{cmd.label}</div>
                  {cmd.description && <div className="text-xs text-ink-mute">{cmd.description}</div>}
                </div>
                {cmd.shortcut && (
                  <span className="text-xs text-ink-mute-2 font-mono px-2 py-0.5 bg-canvas-soft rounded">
                    {cmd.shortcut}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </div>
  );
};

export default CommandPalette;
