'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Eye, EyeOff, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { saveHospitalAction, setHospitalActiveAction } from '@/services/admin.actions';
import { HOSPITAL_TYPES, HOSPITAL_TYPE_LABEL } from '@/config/constants';
import type { Hospital } from '@/types/domain';

const BLANK = {
  name: '',
  type: 'private' as (typeof HOSPITAL_TYPES)[number],
  addressLine: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  website: '',
  latitude: 0,
  longitude: 0,
  hasEmergency: false,
  emergencyVerified: false,
  emergencyVerifiedSource: '',
  operatingHours: '',
  facilities: [] as string[],
  isActive: true,
  bedsTotal: '' as number | '',
  bedsSource: '' as '' | 'official-website' | 'govt' | 'osm' | 'manual',
  bedsSourceUrl: '',
  bedsQuote: '',
};

/**
 * Hospital directory management.
 *
 * Two fields here carry more weight than the rest:
 *
 *   * COORDINATES decide what "2.3 km away" means to someone looking for care.
 *     They are required, and the form says where to get a real pair rather
 *     than inviting a guess.
 *   * EMERGENCY VERIFIED decides whether MediReach tells someone in a crisis
 *     that a facility has an emergency department. It cannot be set without
 *     naming the source it was checked against — enforced by the Zod schema
 *     here, and independently by a CHECK constraint in the database.
 */
export function HospitalManager({ hospitals }: { hospitals: Hospital[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState(BLANK);
  const [facilitiesText, setFacilitiesText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function openNew() {
    setDraft(BLANK);
    setFacilitiesText('');
    setEditingId(null);
    setError(null);
    setOpen(true);
  }

  function openEdit(hospital: Hospital) {
    setDraft({
      name: hospital.name,
      type: hospital.type,
      addressLine: hospital.addressLine,
      city: hospital.city,
      state: hospital.state,
      pincode: hospital.pincode ?? '',
      phone: hospital.phone ?? '',
      website: hospital.website ?? '',
      latitude: hospital.latitude,
      longitude: hospital.longitude,
      hasEmergency: hospital.hasEmergency,
      emergencyVerified: hospital.emergencyVerified,
      emergencyVerifiedSource: hospital.emergencyVerifiedSource ?? '',
      operatingHours: hospital.operatingHours ?? '',
      facilities: hospital.facilities,
      isActive: hospital.isActive,
      bedsTotal: hospital.bedsTotal ?? '',
      bedsSource:
        (hospital.bedsSource as typeof BLANK.bedsSource | undefined | null) ?? '',
      bedsSourceUrl: hospital.bedsSourceUrl ?? '',
      bedsQuote: hospital.bedsQuote ?? '',
    });
    setFacilitiesText(hospital.facilities.join(', '));
    setEditingId(hospital.id);
    setError(null);
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    setError(null);

    const facilities = facilitiesText
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean);

    const result = await saveHospitalAction(
      { ...draft, facilities },
      editingId ?? undefined,
    );

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setOpen(false);
    router.refresh();
  }

  async function toggleActive(hospital: Hospital) {
    const result = await setHospitalActiveAction(hospital.id, !hospital.isActive);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  const set = <K extends keyof typeof BLANK>(key: K, value: (typeof BLANK)[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={openNew}>
          <Plus className="size-4.5" aria-hidden />
          Add hospital
        </Button>
      </div>

      {error && !open && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      <ul className="space-y-3">
        {hospitals.map((hospital) => (
          <li
            key={hospital.id}
            className="flex flex-wrap items-start gap-3 rounded-xl border border-hairline bg-white p-4"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-ink">{hospital.name}</p>
                <Badge tone="brand">{HOSPITAL_TYPE_LABEL[hospital.type]}</Badge>
                {hospital.emergencyVerified && <Badge tone="danger">Emergency verified</Badge>}
                {hospital.hasEmergency && !hospital.emergencyVerified && (
                  <Badge tone="warning">Emergency unconfirmed</Badge>
                )}
                {hospital.isDemoRecord && <Badge tone="neutral">Demo</Badge>}
                {!hospital.isActive && <Badge tone="neutral">Withdrawn</Badge>}
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                {hospital.addressLine}, {hospital.city}, {hospital.state}
              </p>
              <p className="mt-0.5 font-mono text-xs text-ink-muted">
                {hospital.latitude.toFixed(5)}, {hospital.longitude.toFixed(5)}
              </p>
            </div>

            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => toggleActive(hospital)}
                aria-label={
                  hospital.isActive
                    ? `Withdraw ${hospital.name} from public search`
                    : `Restore ${hospital.name} to public search`
                }
                className="rounded p-1.5 text-ink-muted hover:bg-slate-100 hover:text-ink"
              >
                {hospital.isActive ? (
                  <Eye className="size-4" aria-hidden />
                ) : (
                  <EyeOff className="size-4" aria-hidden />
                )}
              </button>
              <button
                type="button"
                onClick={() => openEdit(hospital)}
                aria-label={`Edit ${hospital.name}`}
                className="rounded p-1.5 text-ink-muted hover:bg-slate-100 hover:text-brand-700"
              >
                <Pencil className="size-4" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={editingId ? 'Edit hospital' : 'Add a hospital'}
        description="Coordinates and emergency status are published to patients. Enter only what you can verify."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} loading={busy}>
              {editingId ? 'Save changes' : 'Add hospital'}
            </Button>
          </>
        }
      >
        {error && (
          <Alert tone="error" className="mb-4">
            {error}
          </Alert>
        )}

        <div className="space-y-4">
          <Field label="Name" htmlFor="hospital-name" required>
            <Input
              id="hospital-name"
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              maxLength={200}
            />
          </Field>

          <Field label="Type" htmlFor="hospital-type" required>
            <Select
              id="hospital-type"
              value={draft.type}
              onChange={(e) => set('type', e.target.value as typeof draft.type)}
            >
              {HOSPITAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {HOSPITAL_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Address" htmlFor="hospital-address" required>
            <Textarea
              id="hospital-address"
              value={draft.addressLine}
              onChange={(e) => set('addressLine', e.target.value)}
              rows={2}
              maxLength={400}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="City" htmlFor="hospital-city" required>
              <Input
                id="hospital-city"
                value={draft.city}
                onChange={(e) => set('city', e.target.value)}
                maxLength={80}
              />
            </Field>
            <Field label="State" htmlFor="hospital-state" required>
              <Input
                id="hospital-state"
                value={draft.state}
                onChange={(e) => set('state', e.target.value)}
                maxLength={80}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="PIN code" htmlFor="hospital-pincode">
              <Input
                id="hospital-pincode"
                value={draft.pincode}
                onChange={(e) => set('pincode', e.target.value)}
                inputMode="numeric"
                maxLength={6}
              />
            </Field>
            <Field label="Phone" htmlFor="hospital-phone">
              <Input
                id="hospital-phone"
                value={draft.phone}
                onChange={(e) => set('phone', e.target.value)}
                maxLength={20}
              />
            </Field>
          </div>

          <Field label="Website" htmlFor="hospital-website">
            <Input
              id="hospital-website"
              type="url"
              value={draft.website}
              onChange={(e) => set('website', e.target.value)}
              maxLength={300}
              placeholder="https://"
            />
          </Field>

          <fieldset className="rounded-lg border border-hairline p-3">
            <legend className="px-1 text-sm font-semibold text-ink">Location</legend>
            <p className="mb-3 text-xs leading-relaxed text-ink-muted">
              Copy a real pair from Google Maps: right-click the building and click the
              coordinates to copy them. These decide the distance patients are shown — an
              approximate guess sends someone to the wrong place.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Latitude" htmlFor="hospital-lat" required>
                <Input
                  id="hospital-lat"
                  type="number"
                  step="0.000001"
                  min={-90}
                  max={90}
                  value={draft.latitude}
                  onChange={(e) => set('latitude', Number(e.target.value))}
                />
              </Field>
              <Field label="Longitude" htmlFor="hospital-lng" required>
                <Input
                  id="hospital-lng"
                  type="number"
                  step="0.000001"
                  min={-180}
                  max={180}
                  value={draft.longitude}
                  onChange={(e) => set('longitude', Number(e.target.value))}
                />
              </Field>
            </div>
          </fieldset>

          <fieldset className="rounded-lg border border-red-200 bg-red-50/40 p-3">
            <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-emergency">
              <AlertTriangle className="size-4" aria-hidden />
              Emergency services
            </legend>

            <Checkbox
              checked={draft.hasEmergency}
              onChange={(e) => {
                const on = e.target.checked;
                setDraft((d) => ({
                  ...d,
                  hasEmergency: on,
                  // Verification cannot outlive the claim it verifies.
                  emergencyVerified: on ? d.emergencyVerified : false,
                  emergencyVerifiedSource: on ? d.emergencyVerifiedSource : '',
                }));
              }}
              label="This facility has an emergency department"
            />

            {draft.hasEmergency && (
              <>
                <Checkbox
                  className="mt-3"
                  checked={draft.emergencyVerified}
                  onChange={(e) => set('emergencyVerified', e.target.checked)}
                  label="I have verified this against a source"
                  hint="Only verified facilities are offered to someone searching during an emergency"
                />

                {draft.emergencyVerified && (
                  <Field
                    label="What did you check?"
                    htmlFor="hospital-source"
                    className="mt-3"
                    required
                  >
                    <Input
                      id="hospital-source"
                      value={draft.emergencyVerifiedSource}
                      onChange={(e) => set('emergencyVerifiedSource', e.target.value)}
                      maxLength={300}
                      placeholder="e.g. State health directory entry, checked 19 Dec 2026"
                    />
                  </Field>
                )}
              </>
            )}
          </fieldset>

          <Field label="Opening hours" htmlFor="hospital-hours">
            <Input
              id="hospital-hours"
              value={draft.operatingHours}
              onChange={(e) => set('operatingHours', e.target.value)}
              maxLength={200}
              placeholder="Open 24 hours, or Mon-Sat 08:00-20:00"
            />
          </Field>

          <Field
            label="Facilities"
            htmlFor="hospital-facilities"
            hint="Comma separated, e.g. ICU, Pharmacy, Blood bank"
          >
            <Input
              id="hospital-facilities"
              value={facilitiesText}
              onChange={(e) => setFacilitiesText(e.target.value)}
            />
          </Field>

          {/*
            Bed capacity is grouped with its provenance, not left as a lone
            number field, for the same reason the emergency flag is grouped
            with its source above: this is a figure a patient may act on, and
            the database refuses it without a source anyway
            (hospitals_beds_have_a_source). Leaving the count blank clears the
            rest, so there is no way to strand a source on a deleted figure.
          */}
          <fieldset className="rounded-lg border border-hairline p-4">
            <legend className="px-1.5 text-sm font-semibold text-ink">Bed capacity</legend>

            <p className="mb-3 text-xs text-ink-muted">
              Leave the count blank if it is not known — the page then says &ldquo;not
              recorded&rdquo;, which is better than a number nobody can check. Beware of
              group-wide figures: a chain&rsquo;s &ldquo;1,200 beds across 14 cities&rdquo; is
              not this building&rsquo;s capacity.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Beds" htmlFor="hospital-beds">
                <Input
                  id="hospital-beds"
                  type="number"
                  min={1}
                  max={20000}
                  value={draft.bedsTotal}
                  onChange={(e) =>
                    set('bedsTotal', e.target.value === '' ? '' : Number(e.target.value))
                  }
                  placeholder="Unknown"
                />
              </Field>

              <Field label="Where from" htmlFor="hospital-beds-source">
                <Select
                  id="hospital-beds-source"
                  value={draft.bedsSource}
                  onChange={(e) =>
                    set('bedsSource', e.target.value as typeof BLANK.bedsSource)
                  }
                >
                  <option value="">Select a source…</option>
                  <option value="official-website">The hospital&rsquo;s own website</option>
                  <option value="govt">Government registry</option>
                  <option value="osm">OpenStreetMap</option>
                  <option value="manual">Told to us directly</option>
                </Select>
              </Field>
            </div>

            {draft.bedsTotal !== '' && (
              <div className="mt-4 space-y-4">
                <Field
                  label="Source page"
                  htmlFor="hospital-beds-url"
                  hint="The exact page the figure was read on, so a reader can check it"
                >
                  <Input
                    id="hospital-beds-url"
                    value={draft.bedsSourceUrl}
                    onChange={(e) => set('bedsSourceUrl', e.target.value)}
                    maxLength={500}
                    placeholder="https://example-hospital.com/about-us"
                  />
                </Field>

                <Field
                  label="Quoted sentence"
                  htmlFor="hospital-beds-quote"
                  hint="Paste the sentence verbatim. It is shown to patients under the number."
                >
                  <Input
                    id="hospital-beds-quote"
                    value={draft.bedsQuote}
                    onChange={(e) => set('bedsQuote', e.target.value)}
                    maxLength={300}
                    placeholder="Our 35-bedded hospital is equipped with…"
                  />
                </Field>
              </div>
            )}
          </fieldset>

          <Checkbox
            checked={draft.isActive}
            onChange={(e) => set('isActive', e.target.checked)}
            label="Listed publicly"
            hint="Unchecking withdraws it from search without deleting the record"
          />
        </div>
      </Dialog>
    </>
  );
}
