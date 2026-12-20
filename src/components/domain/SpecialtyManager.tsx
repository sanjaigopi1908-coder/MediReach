'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Input, Textarea, Checkbox } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { SpecialtyIcon } from './SpecialtyIcon';
import { saveSpecialtyAction } from '@/services/admin.actions';

interface SpecialtyItem {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  description: string | null;
  isActive: boolean;
}

const BLANK = { name: '', slug: '', description: '', icon: '', isActive: true };

/** Derive a URL slug from a display name, matching specialties_slug_format. */
function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function SpecialtyManager({ specialties }: { specialties: SpecialtyItem[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<SpecialtyItem | null>(null);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(BLANK);
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function openNew() {
    setDraft(BLANK);
    setEditing(null);
    setSlugTouched(false);
    setError(null);
    setOpen(true);
  }

  function openEdit(specialty: SpecialtyItem) {
    setDraft({
      name: specialty.name,
      slug: specialty.slug,
      description: specialty.description ?? '',
      icon: specialty.icon ?? '',
      isActive: specialty.isActive,
    });
    setEditing(specialty);
    // Never silently rewrite an existing slug: it is in URLs patients may have
    // bookmarked and in links already shared.
    setSlugTouched(true);
    setError(null);
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    setError(null);
    const result = await saveSpecialtyAction(draft, editing?.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={openNew}>
          <Plus className="size-4.5" aria-hidden />
          Add specialty
        </Button>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {specialties.map((specialty) => (
          <li
            key={specialty.id}
            className="flex items-start gap-3 rounded-xl border border-hairline bg-white p-4"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <SpecialtyIcon name={specialty.icon} className="size-5" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate font-semibold text-ink">{specialty.name}</p>
                {!specialty.isActive && <Badge tone="neutral">Inactive</Badge>}
              </div>
              <p className="truncate text-xs text-ink-muted">/{specialty.slug}</p>
              {specialty.description && (
                <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{specialty.description}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => openEdit(specialty)}
              aria-label={`Edit ${specialty.name}`}
              className="rounded p-1.5 text-ink-muted hover:bg-slate-100 hover:text-brand-700"
            >
              <Pencil className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a specialty'}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} loading={busy}>
              {editing ? 'Save changes' : 'Add specialty'}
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
          <Field label="Name" htmlFor="specialty-name" required>
            <Input
              id="specialty-name"
              value={draft.name}
              onChange={(e) => {
                const name = e.target.value;
                setDraft((d) => ({
                  ...d,
                  name,
                  slug: slugTouched ? d.slug : slugify(name),
                }));
              }}
              maxLength={80}
              placeholder="Cardiology"
            />
          </Field>

          <Field
            label="Slug"
            htmlFor="specialty-slug"
            hint={
              editing
                ? 'Changing this breaks existing links to the specialty.'
                : 'Used in the URL, e.g. /doctors?specialty=cardiology'
            }
            required
          >
            <Input
              id="specialty-slug"
              value={draft.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setDraft((d) => ({ ...d, slug: e.target.value }));
              }}
              maxLength={80}
              placeholder="cardiology"
            />
          </Field>

          <Field
            label="Icon"
            htmlFor="specialty-icon"
            hint="A Lucide icon name such as heart-pulse. Falls back to a stethoscope."
          >
            <Input
              id="specialty-icon"
              value={draft.icon}
              onChange={(e) => setDraft((d) => ({ ...d, icon: e.target.value }))}
              maxLength={60}
              placeholder="heart-pulse"
            />
          </Field>

          <Field label="Description" htmlFor="specialty-description">
            <Textarea
              id="specialty-description"
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
              rows={3}
              maxLength={400}
              placeholder="Heart and circulatory conditions"
            />
          </Field>

          <Checkbox
            checked={draft.isActive}
            onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}
            label="Active"
            hint="Inactive specialties are hidden from patients but keep their existing doctors"
          />
        </div>
      </Dialog>
    </>
  );
}
