import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { ItemCategory, ItemStatus, ReportType } from "@/types/report";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const CAMPUS_TIMEZONE = process.env.NEXT_PUBLIC_TIMEZONE || "Asia/Kolkata";

export function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: CAMPUS_TIMEZONE,
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: CAMPUS_TIMEZONE,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return dateString;
  }
}

export function timeAgo(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (seconds < 60) return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months}mo ago`;
    return `${Math.floor(months / 12)}y ago`;
  } catch {
    return dateString;
  }
}

export const CATEGORY_LABELS: Record<ItemCategory, { label: string; icon: string }> = {
  electronics: { label: "Electronics (Laptops, Phones, Tablets)", icon: "Laptop" },
  earphones: { label: "Earphones & Headphones", icon: "Headphones" },
  chargers: { label: "Chargers & Power Banks", icon: "Zap" },
  bags: { label: "Bags & Backpacks", icon: "Backpack" },
  books: { label: "Books & Notebooks", icon: "BookOpen" },
  stationery: { label: "Stationery & Calculators", icon: "Pencil" },
  water_bottles: { label: "Water Bottles & Flasks", icon: "Coffee" },
  clothing: { label: "Clothing & Outerwear", icon: "Shirt" },
  keys: { label: "Keys & Keychains", icon: "Key" },
  wallets: { label: "Wallets & Purses", icon: "Wallet" },
  student_id: { label: "Student ID Cards", icon: "CreditCard" },
  id_cards: { label: "Student ID Cards (Legacy)", icon: "CreditCard" },
  documents: { label: "Documents & Folders", icon: "FileText" },
  accessories: { label: "Accessories (Watches, Eyewear)", icon: "Watch" },
  sports: { label: "Sports Equipment", icon: "Trophy" },
  other: { label: "Other Belongings", icon: "Package" },
};

export const STATUS_CONFIG: Record<
  ItemStatus,
  { label: string; bg: string; text: string; border: string; dot: string }
> = {
  active: {
    label: "Active",
    bg: "bg-[var(--ll-info-bg)]",
    text: "text-[var(--ll-info)]",
    border: "border-[var(--ll-info-border)]",
    dot: "bg-[var(--ll-info)]",
  },
  matched: {
    label: "Potential Match",
    bg: "bg-[#E9F5D0] dark:bg-[#1E3326]",
    text: "text-[#102F25] dark:text-[#DAF69A]",
    border: "border-[#B9D88D] dark:border-[#365441]",
    dot: "bg-[#163D30] dark:bg-[#DAF69A]",
  },
  pending_claim: {
    label: "Claim in Progress",
    bg: "bg-[var(--ll-warning-bg)]",
    text: "text-[var(--ll-warning)]",
    border: "border-[var(--ll-warning-border)]",
    dot: "bg-[var(--ll-warning)]",
  },
  returned: {
    label: "Returned",
    bg: "bg-[var(--ll-success-bg)]",
    text: "text-[var(--ll-success)]",
    border: "border-[var(--ll-success-border)]",
    dot: "bg-[var(--ll-success)]",
  },
  closed: {
    label: "Closed",
    bg: "bg-[var(--ll-surface-subtle)]",
    text: "text-[var(--ll-ink-muted)]",
    border: "border-[var(--ll-border)]",
    dot: "bg-[var(--ll-ink-subtle)]",
  },
};

export function generateReferenceNumber(prefix: 'LL' | 'FD' | 'CLM'): string {
  const year = new Date().getFullYear();
  const random = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${year}-${random}`;
}

/**
 * Sanitizes URLs to prevent javascript: or data: pseudo-protocol XSS injection in href links
 */
export function sanitizeUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return '#';
  const trimmed = url.trim();
  // Safe relative paths starting with a single /
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  // Safe absolute protocols: http, https, mailto, tel
  if (/^(https?:|mailto:|tel:)/i.test(trimmed)) {
    return trimmed;
  }
  // Fallback to safe anchor
  return '#';
}

export { generateSlug } from './utils/slug';



