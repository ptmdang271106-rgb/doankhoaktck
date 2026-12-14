"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { endImageSession } from "@/app/dang-nhap/actions";
import { siteImages } from "@/lib/site-images";

const icons = {
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  logout: "M10 17l5-5-5-5m5 5H3m9-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-3.9a4 4 0 0 1 0 7.8",
  shield: "M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Zm-3-10 2 2 4-4",
  calendar: "M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
  check: "M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 8 3 3 5-6",
  file: "M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 0v6h5M8 13h7m-7 4h5",
  image: "M3 5h18v14H3Zm0 11 5-5 5 5 3-3 5 5M16 9h.01",
  chat: "M21 11a8 8 0 0 1-8 8H5l-3 2 1.5-5A8 8 0 0 1 6 5.5 9 9 0 0 1 21 11ZM8 11h.01m4 0h.01m4 0h.01",
  info: "M12 11v5m0-8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  arrow: "m9 18 6-6-6-6",
};

type IconName = keyof typeof icons;
export type StaffNavItem<T extends string> = {
  id: T;
  label: string;
  icon: IconName;
  count?: number;
  href?: string;
};

export function WorkspaceIcon({ name, className }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d={icons[name]} />
  </svg>;
}

export function WorkspaceStats({ items }: { items: { label: string; value: ReactNode; icon: IconName; tone?: "teal" | "amber" | "neutral" }[] }) {
  return (
    <dl className="staff-stats">
      {items.map((item) => (
        <div className="staff-stat" key={item.label}>
          <span className="staff-stat-icon" data-tone={item.tone || "teal"}><WorkspaceIcon name={item.icon} /></span>
          <div>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

export default function StaffWorkspace<T extends string>({
  role, account, scope, active, groups, onSelect, onLogout, logoutPending, showLogout, disabled,
  returnHref = "/", returnLabel = "Trang chủ", subtitle, children,
}: {
  role: string;
  account: string;
  scope?: string;
  active: T;
  groups: { label: string; items: StaffNavItem<T>[] }[];
  onSelect?: (id: T) => void;
  onLogout?: () => void;
  logoutPending?: boolean;
  showLogout?: boolean;
  disabled?: boolean;
  returnHref?: string;
  returnLabel?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const router = useRouter();
  const [navOpen, setNavOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const mainId = useId();
  const drawerId = useId();
  const drawerTitleId = useId();
  const section = groups.flatMap((group) => group.items).find((item) => item.id === active);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) drawer.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  function select(item: StaffNavItem<T>) {
    drawer.current?.close();
    onSelect?.(item.id);
    window.requestAnimationFrame(() => {
      main.current?.focus({ preventScroll: true });
      main.current?.scrollIntoView({ block: "start" });
    });
  }

  async function logout() {
    if (onLogout) return onLogout();
    if (leaving) return;
    setLeaving(true);
    try {
      await endImageSession();
    } finally {
      localStorage.removeItem("ctut_current_user");
      sessionStorage.removeItem("ctut_current_user");
      router.replace("/dang-nhap");
    }
  }

  function renderNav() {
    return <nav aria-label={`Chức năng ${role}`} className="staff-nav" inert={disabled}>
      {groups.map((group) => (
        <div key={group.label} className="staff-nav-group">
          <p className="staff-nav-label">{group.label}</p>
          {group.items.map((item) => {
            const content = <>
              <WorkspaceIcon name={item.icon} />
              <span>{item.label}</span>
              {item.count !== undefined && <small>{item.count}</small>}
            </>;
            return item.href
              ? <Link key={item.id} href={item.href} className="staff-nav-item" aria-current={item.id === active ? "page" : undefined}>{content}</Link>
              : <button key={item.id} type="button" className="staff-nav-item" data-current={item.id === active} aria-pressed={item.id === active} onClick={() => select(item)}>{content}</button>;
          })}
        </div>
      ))}
    </nav>;
  }

  const brand = (
    <Link href="/" className="staff-brand" aria-label="Về trang chủ" title="Về trang chủ">
      <img
        src={siteImages.logo}
        alt="Tuổi trẻ Khoa Kỹ thuật Cơ khí - Trường Đại học Kỹ thuật - Công nghệ Cần Thơ"
        className="staff-brand-logo"
      />
    </Link>
  );

  return (
    <div className="staff-workspace">
      <a className="staff-skip" href={`#${mainId}`}>Đến nội dung chính</a>
      <header className="staff-topbar">
        <div className="staff-topbar-inner">
          <div className="staff-topbar-brand">
            <button type="button" className="staff-icon-button staff-menu-toggle" aria-label="Mở menu quản trị" aria-controls={drawerId} aria-expanded={navOpen}
              onClick={() => { drawer.current?.showModal(); setNavOpen(true); }}>
              <WorkspaceIcon name="menu" />
            </button>
            {brand}
          </div>
          <div className="staff-topbar-actions">
            <Link href={returnHref} className="staff-header-action"><WorkspaceIcon name="home" /><span>{returnLabel}</span></Link>
            {(onLogout || showLogout) && <button type="button" onClick={() => void logout().catch(() => undefined)} disabled={leaving || logoutPending} className="staff-header-action staff-logout"><WorkspaceIcon name="logout" /><span>{leaving || logoutPending ? "Đang thoát" : "Đăng xuất"}</span></button>}
          </div>
        </div>
      </header>
      <div className="staff-grid">
        <aside className="staff-sidebar">
          <div className="staff-sidebar-account"><strong>{role}</strong>{scope && <span>{scope}</span>}</div>
          {renderNav()}
        </aside>
        <main id={mainId} ref={main} tabIndex={-1} className="staff-main">
          <div className="staff-heading">
            <div className="staff-crumb"><span>{role}</span><WorkspaceIcon name="arrow" /><span className="staff-crumb-current">{section?.label}</span></div>
            <h1>{section?.label || role}</h1>
            {(subtitle || scope) && <p>{subtitle || scope}</p>}
            <div className="staff-identity"><span aria-hidden="true">{account.trim().split(/\s+/).at(-1)?.slice(0, 1).toUpperCase()}</span><p>{account}</p></div>
          </div>
          <div className="staff-content">{children}</div>
        </main>
      </div>
      <dialog ref={drawer} id={drawerId} aria-labelledby={drawerTitleId} className="staff-drawer"
        onClose={() => setNavOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="staff-drawer-panel">
          <div className="staff-drawer-head">
            <div className="staff-sidebar-account"><strong id={drawerTitleId}>{role}</strong><span>{scope || account}</span></div>
            <button type="button" className="staff-icon-button" aria-label="Đóng menu quản trị" onClick={() => drawer.current?.close()}><WorkspaceIcon name="close" /></button>
          </div>
          {renderNav()}
        </div>
      </dialog>
    </div>
  );
}
