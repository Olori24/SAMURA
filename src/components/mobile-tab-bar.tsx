"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Cable, FileSearch, FolderKanban, LayoutGrid, MessagesSquare } from "lucide-react";

// One primary mobile pattern for every signed-in surface (chat and
// studio): a floating pill, five labelled destinations, 56px targets,
// safe-area insets in globals.css. The bar hides while the keyboard is
// open (editable field focused) and while the chat history drawer is
// open, so it never covers the composer or the drawer actions.
const tabs = [
  { href: "/chat", label: "Chat", icon: MessagesSquare, match: (p: string) => p.startsWith("/chat") },
  { href: "/studio/workspace", label: "Workspace", icon: FolderKanban, match: (p: string) => p.startsWith("/studio/workspace") },
  { href: "/studio", label: "Studio", icon: LayoutGrid, match: (p: string) => p === "/studio" || (p.startsWith("/studio/") && !p.startsWith("/studio/workspace") && !p.startsWith("/studio/connect") && !p.startsWith("/studio/file-analysis")) },
  { href: "/studio/file-analysis", label: "Files", icon: FileSearch, match: (p: string) => p.startsWith("/studio/file-analysis") },
  { href: "/studio/connect", label: "Connect", icon: Cable, match: (p: string) => p.startsWith("/studio/connect") },
] as const;

export default function MobileTabBar() {
  const pathname = usePathname() ?? "";
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const isEditable = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable);
    const onFocusIn = (e: FocusEvent) => { if (isEditable(e.target)) setKeyboardOpen(true); };
    const onFocusOut = (e: FocusEvent) => { if (!isEditable(e.relatedTarget)) setKeyboardOpen(false); };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => { document.removeEventListener("focusin", onFocusIn); document.removeEventListener("focusout", onFocusOut); };
  }, []);
  if (!pathname.startsWith("/studio") && !pathname.startsWith("/chat")) return null;
  return (
    <nav aria-label="SAMURA main" data-hidden={keyboardOpen || undefined} className="samura-tabbar">
      {tabs.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={active ? "samura-tab samura-tab-active" : "samura-tab"} data-active={active || undefined}>
            <Icon size={20} aria-hidden="true" strokeWidth={active ? 2.4 : 1.8} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
