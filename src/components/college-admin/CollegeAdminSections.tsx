'use client';

import React, { useState } from 'react';
import {
  MapPin,
  Plus,
  Pencil,
  Trash2,
  Globe,
  ShieldCheck,
  Flag,
  MessageSquareWarning,
  EyeOff,
  Eye,
  CheckCircle2,
  XCircle,
  BarChart3,
  ScrollText,
  Settings,
  Save,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Drawer } from '@/components/ui/Drawer';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { SearchInput } from '@/components/ui/SearchInput';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import { EmptyState } from '@/components/common/EmptyState';
import { toSafeExternalHref } from '@/lib/validation/url';

const LOCATION_TYPES = [
  { value: 'security_desk', label: 'Security desk / Lost & Found office' },
  { value: 'reception', label: 'Campus reception' },
  { value: 'library', label: 'Library' },
  { value: 'academic_building', label: 'Academic building / Classrooms' },
  { value: 'laboratory', label: 'Laboratory' },
  { value: 'cafeteria', label: 'Cafeteria / Dining area' },
  { value: 'hostel_common_area', label: 'Hostel common area' },
  { value: 'sports_facility', label: 'Sports facility' },
  { value: 'auditorium', label: 'Auditorium' },
  { value: 'parking_area', label: 'Parking area' },
  { value: 'other', label: 'Other campus location' },
];

export interface CampusItem {
  id: string;
  name: string;
  code: string;
  addressLabel: string;
  lostFoundDeskRoom: string;
  operatingHours: string;
  contactEmail: string;
  status: string;
  _count?: { items: number };
  locations: Array<{
    id: string;
    campusId: string;
    name: string;
    building: string;
    floorLabel?: string | null;
    locationType: string;
    hasDesk: boolean;
    active: boolean;
    _count?: { items: number };
  }>;
}

export interface DomainItem {
  id: string;
  domain: string;
  verificationStatus: string;
  verifiedAt?: string | null;
  verificationSource?: string | null;
  isPrimary: boolean;
}

export interface FlaggedItemRow {
  id: string;
  itemId: string;
  category: string;
  reason: string;
  status: string;
  flaggedBy?: { name: string; email: string } | null;
  item?: {
    id: string;
    reportNumber: string;
    name: string;
    type: string;
    status: string;
    isArchived: boolean;
    reporter?: { name: string; email: string };
  } | null;
  createdAt: string;
}

export interface ReportedMessageRow {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
  reporter?: { name: string; email: string } | null;
  message?: {
    id: string;
    content: string;
    sender?: { name: string; email: string } | null;
  } | null;
}

export interface AuditLogRow {
  id: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: string | null;
  actorName: string;
  actorEmail?: string | null;
  actorRole?: string | null;
  timestamp: string;
}

// ==============================================================================
// 1. CAMPUSES & LOCATIONS FULL CRUD
// ==============================================================================

interface CampusesSectionProps {
  collegeId: string;
  campuses: CampusItem[];
  canEdit: boolean;
  onRefresh: () => void | Promise<void>;
  onSuccess: (title: string, msg?: string) => void;
  onError: (title: string, msg?: string) => void;
}

export function CampusesLocationsSection({
  collegeId,
  campuses,
  canEdit,
  onRefresh,
  onSuccess,
  onError,
}: CampusesSectionProps) {
  const [campusModalOpen, setCampusModalOpen] = useState(false);
  const [editingCampus, setEditingCampus] = useState<CampusItem | null>(null);
  const [campusName, setCampusName] = useState('');
  const [campusCode, setCampusCode] = useState('');
  const [addressLabel, setAddressLabel] = useState('');
  const [deskRoom, setDeskRoom] = useState('');
  const [operatingHours, setOperatingHours] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [savingCampus, setSavingCampus] = useState(false);

  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<CampusItem['locations'][number] | null>(null);
  const [locCampusId, setLocCampusId] = useState('');
  const [locName, setLocName] = useState('');
  const [locBuilding, setLocBuilding] = useState('');
  const [locFloor, setLocFloor] = useState('');
  const [locType, setLocType] = useState('academic_building');
  const [locHasDesk, setLocHasDesk] = useState(false);
  const [locActive, setLocActive] = useState(true);
  const [savingLoc, setSavingLoc] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
    itemsCount: number;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openCreateCampus = () => {
    setEditingCampus(null);
    setCampusName('');
    setCampusCode('');
    setAddressLabel('');
    setDeskRoom('Main Security / Lost & Found Desk');
    setOperatingHours('Mon - Sat: 8:30 AM - 6:00 PM');
    setContactEmail('');
    setCampusModalOpen(true);
  };

  const openEditCampus = (camp: CampusItem) => {
    setEditingCampus(camp);
    setCampusName(camp.name);
    setCampusCode(camp.code);
    setAddressLabel(camp.addressLabel);
    setDeskRoom(camp.lostFoundDeskRoom);
    setOperatingHours(camp.operatingHours);
    setContactEmail(camp.contactEmail);
    setCampusModalOpen(true);
  };

  const handleSaveCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCampus(true);
    try {
      const url = editingCampus
        ? `/api/college-admin/campuses/${editingCampus.id}`
        : '/api/college-admin/campuses';
      const res = await fetch(url, {
        method: editingCampus ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeId: collegeId || undefined,
          name: campusName.trim(),
          code: campusCode.trim(),
          addressLabel: addressLabel.trim(),
          lostFoundDeskRoom: deskRoom.trim(),
          operatingHours: operatingHours.trim(),
          contactEmail: contactEmail.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError('Could not save campus', data.error || 'Please check your input.');
        return;
      }
      onSuccess(editingCampus ? 'Campus updated' : 'Campus added', data.message);
      setCampusModalOpen(false);
      await onRefresh();
    } catch {
      onError('Network error', 'Unable to save campus details.');
    } finally {
      setSavingCampus(false);
    }
  };

  const openCreateLocation = (defaultCampusId?: string) => {
    setEditingLoc(null);
    setLocCampusId(defaultCampusId || campuses[0]?.id || '');
    setLocName('');
    setLocBuilding('');
    setLocFloor('');
    setLocType('academic_building');
    setLocHasDesk(false);
    setLocActive(true);
    setLocModalOpen(true);
  };

  const openEditLocation = (loc: CampusItem['locations'][number]) => {
    setEditingLoc(loc);
    setLocCampusId(loc.campusId);
    setLocName(loc.name);
    setLocBuilding(loc.building);
    setLocFloor(loc.floorLabel || '');
    setLocType(loc.locationType || 'academic_building');
    setLocHasDesk(Boolean(loc.hasDesk));
    setLocActive(Boolean(loc.active));
    setLocModalOpen(true);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLoc(true);
    try {
      const url = editingLoc
        ? `/api/college-admin/locations/${editingLoc.id}`
        : '/api/college-admin/locations';
      const res = await fetch(url, {
        method: editingLoc ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campusId: locCampusId,
          name: locName.trim(),
          building: locBuilding.trim(),
          floorLabel: locFloor.trim() || null,
          locationType: locType,
          hasDesk: locHasDesk,
          ...(editingLoc ? { active: locActive } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError('Could not save location', data.error || 'Please check your input.');
        return;
      }
      onSuccess(editingLoc ? 'Location updated' : 'Location added', data.message);
      setLocModalOpen(false);
      await onRefresh();
    } catch {
      onError('Network error', 'Unable to save campus location.');
    } finally {
      setSavingLoc(false);
    }
  };

  const handleDeleteLocation = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/college-admin/locations/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError('Could not update location', data.error || 'Operation failed.');
        return;
      }
      onSuccess(
        data.mode === 'deleted' ? 'Location removed' : 'Location deactivated',
        data.message
      );
      setDeleteTarget(null);
      await onRefresh();
    } catch {
      onError('Network error', 'Unable to remove location.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
            Campuses &amp; custody locations
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Configure official handover desks, building drop-offs, and selectable report locations.
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => openCreateLocation()}>
              <Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Add location
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={openCreateCampus}>
              <Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Add campus
            </Button>
          </div>
        )}
      </div>

      {campuses.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="No campuses configured"
          description="Add your university campus and official lost-and-found desk to let students tag accurate handover locations."
          actionLabel={canEdit ? 'Add campus' : undefined}
          onAction={canEdit ? openCreateCampus : undefined}
        />
      ) : (
        <div className="space-y-5">
          {campuses.map((camp) => (
            <section
              key={camp.id}
              className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden"
            >
              <div className="p-5 border-b border-[var(--ll-border)] flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                      {camp.name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md font-mono text-[12px] font-semibold bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]">
                      {camp.code}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[12px] font-medium bg-[var(--ll-success-bg)] text-[var(--ll-success)]">
                      {camp.locations.filter((l) => l.active).length} active locations
                    </span>
                  </div>
                  <p className="text-[13px] text-[var(--ll-ink-muted)]">{camp.addressLabel}</p>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-[13px] text-[var(--ll-ink-muted)]">
                    <span>
                      <strong className="text-[var(--ll-ink)]">Custody desk:</strong>{' '}
                      {camp.lostFoundDeskRoom}
                    </span>
                    <span>
                      <strong className="text-[var(--ll-ink)]">Hours:</strong> {camp.operatingHours}
                    </span>
                    <span>
                      <strong className="text-[var(--ll-ink)]">Contact:</strong> {camp.contactEmail}
                    </span>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditCampus(camp)}
                    >
                      <Pencil className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                      Edit campus
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openCreateLocation(camp.id)}
                    >
                      <Plus className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                      Add location
                    </Button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13.5px] tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/60 text-[12.5px] font-semibold text-[var(--ll-ink-muted)]">
                      <th className="px-5 py-3">Location name</th>
                      <th className="px-4 py-3">Building &amp; floor</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Handover desk</th>
                      <th className="px-4 py-3">Status</th>
                      {canEdit && <th className="px-5 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ll-border)]">
                    {camp.locations.map((loc) => (
                      <tr key={loc.id} className="hover:bg-[var(--ll-surface-subtle)]/40">
                        <td className="px-5 py-3 font-medium text-[var(--ll-ink)]">{loc.name}</td>
                        <td className="px-4 py-3 text-[var(--ll-ink-muted)]">
                          {loc.building}
                          {loc.floorLabel ? ` · ${loc.floorLabel}` : ''}
                        </td>
                        <td className="px-4 py-3 text-[var(--ll-ink-muted)] capitalize">
                          {loc.locationType.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-3">
                          {loc.hasDesk ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[12px] font-semibold bg-[var(--ll-success-bg)] text-[var(--ll-success)]">
                              Staffed desk
                            </span>
                          ) : (
                            <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">Drop-off / Area</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[12px] font-semibold ${
                              loc.active
                                ? 'bg-[var(--ll-info-bg)] text-[var(--ll-info)]'
                                : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-subtle)]'
                            }`}
                          >
                            {loc.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        {canEdit && (
                          <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditLocation(loc)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove ${loc.name}`}
                              onClick={() =>
                                setDeleteTarget({
                                  id: loc.id,
                                  name: loc.name,
                                  itemsCount: loc._count?.items || 0,
                                })
                              }
                            >
                              <Trash2 className="w-4 h-4 text-[var(--ll-danger)]" aria-hidden="true" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Create / Edit Campus Modal */}
      <Modal
        isOpen={campusModalOpen}
        onClose={() => setCampusModalOpen(false)}
        title={editingCampus ? `Edit campus: ${editingCampus.name}` : 'Add campus'}
        description="Official custody desk name and hours appear on approved handover instructions."
        maxWidth="md"
      >
        <form onSubmit={handleSaveCampus} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                label="Campus name *"
                value={campusName}
                onChange={(e) => setCampusName(e.target.value)}
                placeholder="Greater Noida Main Campus"
                required
              />
            </div>
            <Input
              label="Code *"
              value={campusCode}
              onChange={(e) => setCampusCode(e.target.value)}
              placeholder="GN-MAIN"
              required
            />
          </div>
          <Input
            label="Campus address *"
            value={addressLabel}
            onChange={(e) => setAddressLabel(e.target.value)}
            placeholder="Plot 16-18, Knowledge Park II, Greater Noida"
            required
          />
          <Input
            label="Official Lost & Found / Security desk room *"
            value={deskRoom}
            onChange={(e) => setDeskRoom(e.target.value)}
            placeholder="Main Security Desk, Ground Floor"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Operating hours"
              value={operatingHours}
              onChange={(e) => setOperatingHours(e.target.value)}
              placeholder="Mon - Sat: 8:30 AM - 6:00 PM"
            />
            <Input
              label="Desk contact email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="support@lostlink.cv"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button type="button" variant="outline" size="sm" onClick={() => setCampusModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={savingCampus}>
              {editingCampus ? 'Save campus' : 'Create campus'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Location Modal */}
      <Modal
        isOpen={locModalOpen}
        onClose={() => setLocModalOpen(false)}
        title={editingLoc ? `Edit location: ${editingLoc.name}` : 'Add campus location'}
        description="Students select from active locations when filing lost or found reports."
        maxWidth="md"
      >
        <form onSubmit={handleSaveLocation} className="space-y-3.5">
          {!editingLoc && (
            <div>
              <label
                htmlFor="ca-loc-campus"
                className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
              >
                Campus *
              </label>
              <select
                id="ca-loc-campus"
                value={locCampusId}
                onChange={(e) => setLocCampusId(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
              >
                <option value="">Select campus...</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <Input
            label="Location name *"
            value={locName}
            onChange={(e) => setLocName(e.target.value)}
            placeholder="e.g. Central Library Help Desk"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Building *"
              value={locBuilding}
              onChange={(e) => setLocBuilding(e.target.value)}
              placeholder="e.g. Academic Block A"
              required
            />
            <Input
              label="Floor / wing (optional)"
              value={locFloor}
              onChange={(e) => setLocFloor(e.target.value)}
              placeholder="e.g. Ground Floor"
            />
          </div>

          <div>
            <label
              htmlFor="ca-loc-type"
              className="block text-[13px] font-medium text-[var(--ll-ink)] mb-1.5"
            >
              Location category
            </label>
            <select
              id="ca-loc-type"
              value={locType}
              onChange={(e) => setLocType(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] text-[14px] text-[var(--ll-ink)]"
            >
              {LOCATION_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-[13.5px]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={locHasDesk}
                onChange={(e) => setLocHasDesk(e.target.checked)}
                className="w-4 h-4 rounded accent-[#163D30]"
              />
              <span>Staffed handover / custody desk</span>
            </label>
            {editingLoc && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={locActive}
                  onChange={(e) => setLocActive(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#163D30]"
                />
                <span>Active in student report forms</span>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ll-border)]">
            <Button type="button" variant="outline" size="sm" onClick={() => setLocModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={savingLoc}>
              {editingLoc ? 'Save location' : 'Add location'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteLocation()}
        isLoading={isDeleting}
        variant="destructive"
        title={
          deleteTarget && deleteTarget.itemsCount > 0
            ? `Deactivate "${deleteTarget.name}"?`
            : `Remove "${deleteTarget?.name || 'location'}"?`
        }
        message={
          deleteTarget && deleteTarget.itemsCount > 0
            ? `${deleteTarget.itemsCount} existing report(s) reference this location, so it will be hidden from new forms while preserving historical records.`
            : 'This location has no associated item reports and will be permanently removed.'
        }
        confirmLabel={deleteTarget && deleteTarget.itemsCount > 0 ? 'Deactivate' : 'Remove location'}
      />
    </div>
  );
}

// ==============================================================================
// 2. APPROVED INSTITUTIONAL EMAIL DOMAINS
// ==============================================================================

interface DomainsSectionProps {
  collegeId: string;
  domains: DomainItem[];
  approvedDomainsCount: number;
  canSubmit: boolean;
  onRefresh: () => void | Promise<void>;
  onSuccess: (title: string, msg?: string) => void;
  onError: (title: string, msg?: string) => void;
}

export function InstitutionalDomainsSection({
  collegeId,
  domains,
  approvedDomainsCount,
  canSubmit,
  onRefresh,
  onSuccess,
  onError,
}: DomainsSectionProps) {
  const [newDomain, setNewDomain] = useState('');
  const [sourceNote, setSourceNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRequestDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim() || !sourceNote.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/college-admin/domains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeId: collegeId || undefined,
          domain: newDomain.trim(),
          verificationSource: sourceNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError('Domain request rejected', data.error || 'Could not submit domain.');
        return;
      }
      onSuccess('Domain submitted', data.message);
      setNewDomain('');
      setSourceNote('');
      await onRefresh();
    } catch {
      onError('Network error', 'Unable to submit domain verification request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
          Approved student email domains
        </h1>
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
          Only Platform-verified institutional email domains grant automatic verified student membership.
        </p>
      </div>

      <InlineNotice
        tone={approvedDomainsCount > 0 ? 'success' : 'warning'}
        title={
          approvedDomainsCount > 0
            ? `${approvedDomainsCount} verified domain${approvedDomainsCount === 1 ? '' : 's'} active`
            : 'Manual membership review active'
        }
      >
        {approvedDomainsCount > 0
          ? 'Students signing up with a verified institutional domain receive automatic campus verification after email OTP confirmation.'
          : 'No student email domain is verified yet. New students automatically enter the Pending Student Approvals queue for campus review.'}
      </InlineNotice>

      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/60 text-[12.5px] font-semibold text-[var(--ll-ink-muted)]">
                <th className="px-5 py-3">Domain</th>
                <th className="px-4 py-3">Verification status</th>
                <th className="px-4 py-3">Source / notes</th>
                <th className="px-5 py-3">Verified on</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ll-border)]">
              {domains.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-[var(--ll-ink-muted)]">
                    No institutional email domains registered yet.
                  </td>
                </tr>
              ) : (
                domains.map((d) => (
                  <tr key={d.id}>
                    <td className="px-5 py-3.5 font-mono font-semibold text-[var(--ll-ink)]">
                      @{d.domain}
                      {d.isPrimary && (
                        <span className="ml-2 px-1.5 py-0.5 rounded text-[12px] font-sans font-medium bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)]">
                          Primary
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[12px] font-semibold ${
                          d.verificationStatus === 'VERIFIED'
                            ? 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                            : d.verificationStatus === 'REJECTED' || d.verificationStatus === 'REVOKED'
                            ? 'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)]'
                            : 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                        }`}
                      >
                        {d.verificationStatus.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[var(--ll-ink-muted)] max-w-md">
                      {d.verificationSource || '—'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[12.5px] text-[var(--ll-ink-muted)]">
                      {d.verifiedAt ? new Date(d.verifiedAt).toLocaleDateString() : 'Pending approval'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {canSubmit && (
        <form
          onSubmit={handleRequestDomain}
          className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4 max-w-2xl"
        >
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
            <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
              Submit official domain for verification
            </h2>
          </div>
          <p className="text-[13px] text-[var(--ll-ink-muted)]">
            Candidate domains remain <span className="font-mono">PENDING_VERIFICATION</span> until a
            Platform Administrator confirms institutional IT ownership.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Institutional domain *"
              placeholder="e.g. students.iilm.edu"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              required
            />
            <Input
              label="IT authorization reference *"
              placeholder="e.g. Confirmed by IT Office ticket #441"
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting}>
            Submit for Platform review
          </Button>
        </form>
      )}
    </div>
  );
}

// ==============================================================================
// 3. CONTENT MODERATION (FLAGGED LISTINGS + REPORTED MESSAGES)
// ==============================================================================

interface ModerationQueueProps {
  flaggedItems: FlaggedItemRow[];
  reportedMessages: ReportedMessageRow[];
  onModerate: (payload: {
    action:
      | 'HIDE_ITEM'
      | 'RESTORE_ITEM'
      | 'DISMISS_ITEM_FLAG'
      | 'RESOLVE_MESSAGE_REPORT'
      | 'DISMISS_MESSAGE_REPORT';
    targetId: string;
    notes?: string;
  }) => Promise<void>;
}

export function CollegeModerationSection({
  flaggedItems,
  reportedMessages,
  onModerate,
}: ModerationQueueProps) {
  const [subTab, setSubTab] = useState<'items' | 'messages'>('items');
  const [busyId, setBusyId] = useState<string | null>(null);

  const runAction = async (
    key: string,
    payload: Parameters<ModerationQueueProps['onModerate']>[0]
  ) => {
    setBusyId(key);
    try {
      await onModerate(payload);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
          Content &amp; safety moderation
        </h1>
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
          Review student-flagged listings and reported chat messages inside your institution.
        </p>
      </div>

      <div role="tablist" aria-label="Moderation queues" className="inline-flex p-1 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'items'}
          onClick={() => setSubTab('items')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors ${
            subTab === 'items'
              ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-sm'
              : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
          }`}
        >
          <Flag className="w-4 h-4" aria-hidden="true" />
          Flagged listings ({flaggedItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'messages'}
          onClick={() => setSubTab('messages')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors ${
            subTab === 'messages'
              ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-sm'
              : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
          }`}
        >
          <MessageSquareWarning className="w-4 h-4" aria-hidden="true" />
          Reported messages ({reportedMessages.length})
        </button>
      </div>

      {subTab === 'items' ? (
        flaggedItems.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="No flagged item listings"
            description="Student reports of inaccurate, duplicate, or suspicious campus listings will appear here."
            compact
          />
        ) : (
          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-x-auto">
            <table className="w-full text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/60 text-[12.5px] font-semibold text-[var(--ll-ink-muted)]">
                  <th className="px-4 py-3">Listing</th>
                  <th className="px-4 py-3">Flag reason</th>
                  <th className="px-4 py-3">Flagged by</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ll-border)]">
                {flaggedItems.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[var(--ll-ink)]">
                        {f.item?.name || 'Removed item'}
                      </p>
                      <p className="font-mono text-[12px] text-[var(--ll-ink-muted)]">
                        {f.item?.reportNumber || f.itemId}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <span className="inline-block px-2 py-0.5 rounded text-[11.5px] font-semibold bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] mb-1">
                        {f.category}
                      </span>
                      <p className="text-[13px] text-[var(--ll-ink-muted)]">{f.reason}</p>
                    </td>
                    <td className="px-4 py-3.5 text-[13px] text-[var(--ll-ink-muted)]">
                      {f.flaggedBy?.name || 'Student'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md text-[12px] font-semibold ${
                          f.status === 'PENDING'
                            ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                            : 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                        }`}
                      >
                        {f.item?.isArchived ? 'Hidden' : f.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                      {f.item && (
                        <>
                          {f.item.isArchived ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId === f.id}
                              onClick={() =>
                                void runAction(f.id, { action: 'RESTORE_ITEM', targetId: f.itemId })
                              }
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                              Restore
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={busyId === f.id}
                              onClick={() =>
                                void runAction(f.id, { action: 'HIDE_ITEM', targetId: f.itemId })
                              }
                            >
                              <EyeOff className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                              Hide listing
                            </Button>
                          )}
                          {f.status === 'PENDING' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId === f.id}
                              onClick={() =>
                                void runAction(f.id, {
                                  action: 'DISMISS_ITEM_FLAG',
                                  targetId: f.itemId,
                                })
                              }
                            >
                              Dismiss flag
                            </Button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : reportedMessages.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No reported messages"
          description="Abuse or safety reports filed inside campus recovery conversations appear here."
          compact
        />
      ) : (
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-x-auto">
          <table className="w-full text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/60 text-[12.5px] font-semibold text-[var(--ll-ink-muted)]">
                <th className="px-4 py-3">Reported by</th>
                <th className="px-4 py-3">Sender</th>
                <th className="px-4 py-3">Reason &amp; excerpt</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ll-border)]">
              {reportedMessages.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-[var(--ll-ink)]">{m.reporter?.name || 'Student'}</p>
                    <p className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">
                      {new Date(m.createdAt).toLocaleDateString()}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-[var(--ll-ink-muted)]">
                    <p className="font-medium text-[var(--ll-ink)]">{m.message?.sender?.name || '—'}</p>
                    <p className="font-mono text-[12px]">{m.message?.sender?.email || ''}</p>
                  </td>
                  <td className="px-4 py-3.5 max-w-sm">
                    <p className="font-semibold text-[var(--ll-danger)] text-[12.5px]">{m.reason}</p>
                    <p className="text-[13px] text-[var(--ll-ink-muted)] truncate">
                      {m.message?.content || '—'}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md text-[12px] font-semibold ${
                        m.status === 'PENDING'
                          ? 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                          : 'bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                    {m.status === 'PENDING' ? (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={busyId === m.id}
                          onClick={() =>
                            void runAction(m.id, {
                              action: 'RESOLVE_MESSAGE_REPORT',
                              targetId: m.id,
                            })
                          }
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                          Resolve
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busyId === m.id}
                          onClick={() =>
                            void runAction(m.id, {
                              action: 'DISMISS_MESSAGE_REPORT',
                              targetId: m.id,
                            })
                          }
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                          Dismiss
                        </Button>
                      </>
                    ) : (
                      <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ==============================================================================
// 4. INSTITUTIONAL ANALYTICS (REAL DATABASE DATA)
// ==============================================================================

interface AnalyticsSectionProps {
  analytics: {
    funnel: Array<{ stage: string; count: number }>;
    byCategory: Array<{ category: string; count: number }>;
    byCampusLocation: Array<{ location: string; count: number }>;
    custodyBreakdown: Array<{ custodyStatus: string; count: number }>;
  } | null;
  recoveryRate: number;
}

export function CollegeAnalyticsSection({ analytics, recoveryRate }: AnalyticsSectionProps) {
  if (!analytics) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Analytics unavailable"
        description="Institutional recovery analytics appear once campus reports are recorded."
        compact
      />
    );
  }

  const maxFunnel = Math.max(1, ...analytics.funnel.map((f) => f.count));
  const maxCat = Math.max(1, ...analytics.byCategory.map((c) => c.count));

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
            Campus recovery analytics
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Live database metrics across reports, deterministic matches, ownership claims, and confirmed handovers.
          </p>
        </div>
        <div className="px-4 py-2 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-right">
          <span className="text-[12px] text-[var(--ll-ink-muted)] block">Recovery rate</span>
          <span className="font-mono text-[20px] font-bold text-[#163D30] dark:text-[#DAF69A] tabular-nums">
            {recoveryRate}%
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recovery Funnel */}
        <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4">
          <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
            Recovery pipeline
          </h2>
          <div className="space-y-3">
            {analytics.funnel.map((step) => (
              <div key={step.stage} className="space-y-1.5">
                <div className="flex items-center justify-between text-[13.5px]">
                  <span className="font-medium text-[var(--ll-ink)]">{step.stage}</span>
                  <span className="font-mono font-semibold text-[var(--ll-ink)] tabular-nums">
                    {step.count}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--ll-surface-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#163D30] dark:bg-[#DAF69A]"
                    style={{ width: `${Math.max(step.count > 0 ? 6 : 0, Math.round((step.count / maxFunnel) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Category Breakdown */}
        <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-4">
          <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
            Reports by category
          </h2>
          {analytics.byCategory.length === 0 ? (
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] py-6">
              No active category data yet.
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.byCategory.map((cat) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[13.5px]">
                    <span className="capitalize font-medium text-[var(--ll-ink)]">
                      {cat.category.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono font-semibold text-[var(--ll-ink)] tabular-nums">
                      {cat.count}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--ll-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#163D30]/80 dark:bg-[#DAF69A]/85"
                      style={{ width: `${Math.max(8, Math.round((cat.count / maxCat) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Campus Hotspots */}
        <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-3">
          <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
            Top campus locations
          </h2>
          {analytics.byCampusLocation.length === 0 ? (
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] py-4">No location activity yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--ll-border)] text-[13.5px]">
              {analytics.byCampusLocation.map((loc) => (
                <li key={loc.location} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--ll-ink)] truncate">{loc.location}</span>
                  <span className="font-mono font-semibold text-[var(--ll-ink-muted)] tabular-nums">
                    {loc.count} reports
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Found Custody Breakdown */}
        <section className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 space-y-3">
          <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
            Found-item custody split
          </h2>
          {analytics.custodyBreakdown.length === 0 ? (
            <p className="text-[13.5px] text-[var(--ll-ink-muted)] py-4">No found items logged yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--ll-border)] text-[13.5px]">
              {analytics.custodyBreakdown.map((c) => (
                <li key={c.custodyStatus} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--ll-ink)] capitalize">
                    {c.custodyStatus.toLowerCase().replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono font-semibold text-[var(--ll-ink-muted)] tabular-nums">
                    {c.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

// ==============================================================================
// 5. INSTITUTIONAL AUDIT LOGS (SEARCH, FILTER, PAGINATION & METADATA DRAWER)
// ==============================================================================

interface AuditSectionProps {
  logs: AuditLogRow[];
  isLoading: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  page: number;
  totalPages: number;
  onPageChange: (p: number) => void;
}

export function CollegeAuditSection({
  logs,
  isLoading,
  search,
  onSearchChange,
  page,
  totalPages,
  onPageChange,
}: AuditSectionProps) {
  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null);

  const columns: DataTableColumn<AuditLogRow>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      sortable: true,
      sortValue: (row) => new Date(row.timestamp).getTime(),
      render: (row) => (
        <span className="font-mono text-[12.5px] text-[var(--ll-ink-muted)] whitespace-nowrap">
          {new Date(row.timestamp).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      sortable: true,
      render: (row) => (
        <span className="font-mono text-[12px] font-semibold px-2 py-0.5 rounded-md bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)]">
          {row.action}
        </span>
      ),
    },
    {
      key: 'actorName',
      header: 'Actor',
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--ll-ink)]">{row.actorName}</p>
          {row.actorEmail && (
            <p className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">{row.actorEmail}</p>
          )}
        </div>
      ),
    },
    {
      key: 'resourceType',
      header: 'Resource',
      render: (row) => (
        <span className="text-[13px] text-[var(--ll-ink-muted)]">
          {row.resourceType}
          {row.resourceId ? ` · ${row.resourceId.slice(0, 10)}` : ''}
        </span>
      ),
    },
    {
      key: 'details',
      header: 'Inspect',
      align: 'right',
      render: (row) => (
        <Button type="button" variant="outline" size="sm" onClick={() => setSelectedLog(row)}>
          Details
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
            Institutional audit log
          </h1>
          <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
            Immutable history of student verifications, role updates, claim decisions, and handovers.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <SearchInput
            value={search}
            onChange={onSearchChange}
            placeholder="Filter action, resource, or actor..."
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={logs}
        keyExtractor={(row) => row.id}
        caption="Institutional audit log entries"
        isLoading={isLoading}
        emptyTitle="No audit events yet"
        emptyDescription="Administrative and verification actions recorded for this university appear here."
      />

      {totalPages > 1 && (
        <Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} />
      )}

      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || 'Audit entry'}
        description={
          selectedLog ? new Date(selectedLog.timestamp).toLocaleString() : undefined
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-[13.5px]">
            <dl className="grid grid-cols-1 gap-2.5 p-4 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
              <div>
                <dt className="text-[12px] text-[var(--ll-ink-subtle)]">Actor</dt>
                <dd className="font-medium text-[var(--ll-ink)]">
                  {selectedLog.actorName} {selectedLog.actorEmail ? `(${selectedLog.actorEmail})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--ll-ink-subtle)]">Resource</dt>
                <dd className="font-mono text-[13px] text-[var(--ll-ink)]">
                  {selectedLog.resourceType} {selectedLog.resourceId || ''}
                </dd>
              </div>
            </dl>
            <div className="space-y-1.5">
              <p className="text-[12.5px] font-semibold text-[var(--ll-ink-muted)]">
                Recorded metadata
              </p>
              <pre className="p-3.5 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] font-mono text-[12px] text-[var(--ll-ink)] overflow-x-auto whitespace-pre-wrap">
                {selectedLog.metadata
                  ? (() => {
                      try {
                        return JSON.stringify(JSON.parse(selectedLog.metadata), null, 2);
                      } catch {
                        return selectedLog.metadata;
                      }
                    })()
                  : '{}'}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

// ==============================================================================
// 6. INSTITUTION SETTINGS (STRICT COLLEGE_ADMIN ONLY)
// ==============================================================================

interface SettingsSectionProps {
  collegeId: string;
  initialSettings: {
    contactEmail: string;
    contactPhone: string;
    address: string;
    website: string;
    primaryCampusId: string;
    lostFoundDeskRoom: string;
    operatingHours: string;
  };
  canEdit: boolean;
  onSaved: () => void | Promise<void>;
  onSuccess: (title: string, msg?: string) => void;
  onError: (title: string, msg?: string) => void;
}

export function CollegeSettingsSection({
  collegeId,
  initialSettings,
  canEdit,
  onSaved,
  onSuccess,
  onError,
}: SettingsSectionProps) {
  const [contactEmail, setContactEmail] = useState(initialSettings.contactEmail);
  const [contactPhone, setContactPhone] = useState(initialSettings.contactPhone);
  const [address, setAddress] = useState(initialSettings.address);
  const [website, setWebsite] = useState(initialSettings.website);
  const [deskRoom, setDeskRoom] = useState(initialSettings.lostFoundDeskRoom);
  const [operatingHours, setOperatingHours] = useState(initialSettings.operatingHours);
  const [saving, setSaving] = useState(false);

  const safeHref = toSafeExternalHref(website);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    try {
      const res = await fetch('/api/college-admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeId: collegeId || undefined,
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim() || null,
          address: address.trim() || null,
          website: website.trim(),
          primaryCampusId: initialSettings.primaryCampusId || undefined,
          lostFoundDeskRoom: deskRoom.trim() || undefined,
          operatingHours: operatingHours.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError('Save failed', data.error || 'Could not update institution settings.');
        return;
      }
      onSuccess('Settings saved', data.message);
      await onSaved();
    } catch {
      onError('Network error', 'Unable to save institution settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ll-ink)]">
          Institution settings
        </h1>
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
          Official support contact details and primary campus custody desk hours.
        </p>
      </div>

      {!canEdit && (
        <InlineNotice
          tone="info"
          title="Read-only for campus moderators"
        >
          Only a designated University Administrator (COLLEGE_ADMIN) can modify institutional contact settings.
        </InlineNotice>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4"
      >
        <div className="flex items-center gap-2 pb-2 border-b border-[var(--ll-border)]">
          <Settings className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
          <h2 className="font-display text-[15.5px] font-bold text-[var(--ll-ink)]">
            Profile &amp; custody desk contact
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Official support email"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="lostfound@university.edu"
            disabled={!canEdit}
          />
          <Input
            label="Desk phone number"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="Optional office phone"
            disabled={!canEdit}
          />
        </div>

        <Input
          label="Campus street address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          disabled={!canEdit}
        />

        <div className="space-y-1">
          <Input
            label="Institution website (https://)"
            type="url"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://iilm.edu"
            disabled={!canEdit}
          />
          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12.5px] text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              Verify link
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>

        {initialSettings.primaryCampusId && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--ll-border)]">
            <Input
              label="Primary custody desk room"
              value={deskRoom}
              onChange={(e) => setDeskRoom(e.target.value)}
              disabled={!canEdit}
            />
            <Input
              label="Desk operating hours"
              value={operatingHours}
              onChange={(e) => setOperatingHours(e.target.value)}
              disabled={!canEdit}
            />
          </div>
        )}

        {canEdit && (
          <div className="pt-2">
            <Button type="submit" variant="primary" size="md" isLoading={saving}>
              <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Save institution settings
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}

// Keep unused icon import clean
export const _AuditIconRef = ScrollText;
