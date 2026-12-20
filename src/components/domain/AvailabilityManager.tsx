'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CalendarOff, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Dialog, ConfirmDialog } from '@/components/ui/Dialog';
import { Field, Input, Select, Checkbox } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import {
  addAvailabilityExceptionAction,
  deleteAvailabilityExceptionAction,
  deleteAvailabilityRuleAction,
  saveAvailabilityRuleAction,
  setAcceptingPatientsAction,
} from '@/services/availability.actions';
import { SLOT_DURATIONS_MINUTES, WEEKDAYS } from '@/config/constants';
import type { AvailabilityException, DoctorAvailability } from '@/types/domain';

/** Blank rule used when the dialog opens for a new entry. */
const BLANK: Omit<DoctorAvailability, 'id' | 'doctorId'> = {
  weekday: 1,
  startTime: '09:00',
  endTime: '17:00',
  slotDurationMinutes: 30,
  breakStartTime: '13:00',
  breakEndTime: '14:00',
  consultationType: 'both',
  isActive: true,
};

/**
 * Weekly schedule editor.
 *
 * Rules are per weekday and generate the bookable slot inventory. Editing a
 * rule does NOT retroactively move appointments already booked under the old
 * one — the UI says so, because silently stranding a patient's confirmed slot
 * would be worse than the inconvenience of cancelling it explicitly.
 */
export function AvailabilityManager({
  rules,
  exceptions,
  isAcceptingPatients,
}: {
  rules: DoctorAvailability[];
  exceptions: AvailabilityException[];
  isAcceptingPatients: boolean;
}) {
  const router = useRouter();

  const [ruleDialog, setRuleDialog] = React.useState<{
    open: boolean;
    editing: DoctorAvailability | null;
  }>({ open: false, editing: null });
  const [draft, setDraft] = React.useState(BLANK);
  const [exceptionOpen, setExceptionOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<{ kind: 'rule' | 'exception'; id: string } | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [accepting, setAccepting] = React.useState(isAcceptingPatients);

  const byWeekday = React.useMemo(() => {
    const map = new Map<number, DoctorAvailability[]>();
    for (const rule of rules) {
      const list = map.get(rule.weekday) ?? [];
      list.push(rule);
      map.set(rule.weekday, list);
    }
    return map;
  }, [rules]);

  function openNew(weekday: number) {
    setDraft({ ...BLANK, weekday });
    setRuleDialog({ open: true, editing: null });
    setError(null);
  }

  function openEdit(rule: DoctorAvailability) {
    setDraft({
      weekday: rule.weekday,
      startTime: rule.startTime,
      endTime: rule.endTime,
      slotDurationMinutes: rule.slotDurationMinutes,
      breakStartTime: rule.breakStartTime,
      breakEndTime: rule.breakEndTime,
      consultationType: rule.consultationType,
      isActive: rule.isActive,
    });
    setRuleDialog({ open: true, editing: rule });
    setError(null);
  }

  async function saveRule() {
    setBusy(true);
    setError(null);
    const result = await saveAvailabilityRuleAction(draft, ruleDialog.editing?.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRuleDialog({ open: false, editing: null });
    router.refresh();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    const result =
      deleting.kind === 'rule'
        ? await deleteAvailabilityRuleAction(deleting.id)
        : await deleteAvailabilityExceptionAction(deleting.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDeleting(null);
    router.refresh();
  }

  async function toggleAccepting(next: boolean) {
    setAccepting(next); // optimistic
    const result = await setAcceptingPatientsAction(next);
    if (!result.ok) {
      setAccepting(!next); // roll back
      setError(result.error);
    }
  }

  return (
    <div className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}

      {/* Accepting toggle */}
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-ink">Accepting new appointments</p>
            <p className="mt-0.5 text-sm text-ink-soft">
              Turn this off to stop new bookings. Appointments already confirmed are unaffected.
            </p>
          </div>
          <Checkbox
            checked={accepting}
            onChange={(e) => toggleAccepting(e.target.checked)}
            label={accepting ? 'Open for bookings' : 'Paused'}
          />
        </CardBody>
      </Card>

      {/* Weekly schedule */}
      <Card>
        <CardHeader>
          <CardTitle>Weekly consultation hours</CardTitle>
        </CardHeader>
        <CardBody className="space-y-3">
          {WEEKDAYS.map((day) => {
            const dayRules = byWeekday.get(day.value) ?? [];
            return (
              <div
                key={day.value}
                className="flex flex-wrap items-start gap-3 rounded-lg border border-hairline p-3"
              >
                <span className="w-24 shrink-0 pt-1.5 text-sm font-semibold text-ink">
                  {day.label}
                </span>

                <div className="min-w-0 flex-1 space-y-2">
                  {dayRules.length === 0 ? (
                    <p className="pt-1.5 text-sm text-ink-muted">Not working</p>
                  ) : (
                    dayRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex flex-wrap items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm"
                      >
                        <Clock className="size-4 shrink-0 text-ink-muted" aria-hidden />
                        <span className="font-semibold text-ink">
                          {rule.startTime} – {rule.endTime}
                        </span>
                        <span className="text-ink-soft">
                          {rule.slotDurationMinutes} min slots
                        </span>
                        {rule.breakStartTime && rule.breakEndTime && (
                          <span className="text-ink-muted">
                            (break {rule.breakStartTime}–{rule.breakEndTime})
                          </span>
                        )}
                        <Badge tone={rule.consultationType === 'both' ? 'brand' : 'neutral'}>
                          {rule.consultationType === 'both'
                            ? 'In-person & video'
                            : rule.consultationType === 'video'
                              ? 'Video only'
                              : 'In-person only'}
                        </Badge>
                        {!rule.isActive && <Badge tone="warning">Inactive</Badge>}

                        <span className="ml-auto flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(rule)}
                            aria-label={`Edit ${day.label} ${rule.startTime} to ${rule.endTime}`}
                            className="rounded p-1.5 text-ink-muted hover:bg-white hover:text-brand-700"
                          >
                            <Pencil className="size-4" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting({ kind: 'rule', id: rule.id })}
                            aria-label={`Delete ${day.label} ${rule.startTime} to ${rule.endTime}`}
                            className="rounded p-1.5 text-ink-muted hover:bg-white hover:text-red-600"
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <Button variant="ghost" size="sm" onClick={() => openNew(day.value)}>
                  <Plus className="size-4" aria-hidden />
                  Add
                </Button>
              </div>
            );
          })}
        </CardBody>
      </Card>

      {/* Time off */}
      <Card>
        <CardHeader
          action={
            <Button variant="outline" size="sm" onClick={() => setExceptionOpen(true)}>
              <Plus className="size-4" aria-hidden />
              Add time off
            </Button>
          }
        >
          <CardTitle>Time off and exceptions</CardTitle>
        </CardHeader>
        <CardBody>
          {exceptions.length === 0 ? (
            <EmptyState
              icon={<CalendarOff className="size-6" aria-hidden />}
              title="No time off scheduled"
              description="Add leave or a half-day and those slots stop being offered."
            />
          ) : (
            <ul className="space-y-2">
              {exceptions.map((exception) => {
                const [y, m, d] = exception.date.split('-').map(Number);
                return (
                  <li
                    key={exception.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-hairline px-3 py-2.5 text-sm"
                  >
                    <CalendarOff className="size-4 shrink-0 text-amber-600" aria-hidden />
                    <span className="font-semibold text-ink">
                      {new Date(y, m - 1, d).toLocaleDateString('en-IN', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span className="text-ink-soft">
                      {exception.isFullDay
                        ? 'Full day'
                        : `${exception.startTime} – ${exception.endTime}`}
                    </span>
                    {exception.reason && (
                      <span className="text-ink-muted">· {exception.reason}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleting({ kind: 'exception', id: exception.id })}
                      aria-label={`Remove time off on ${exception.date}`}
                      className="ml-auto rounded p-1.5 text-ink-muted hover:bg-slate-100 hover:text-red-600"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <RuleDialog
        open={ruleDialog.open}
        editing={ruleDialog.editing !== null}
        draft={draft}
        setDraft={setDraft}
        busy={busy}
        onClose={() => setRuleDialog({ open: false, editing: null })}
        onSave={saveRule}
      />

      <ExceptionDialog
        open={exceptionOpen}
        onClose={() => setExceptionOpen(false)}
        onSaved={() => {
          setExceptionOpen(false);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={busy}
        title={deleting?.kind === 'rule' ? 'Delete this working window?' : 'Remove this time off?'}
        confirmLabel="Delete"
        tone="danger"
        message={
          deleting?.kind === 'rule'
            ? 'Future slots generated from this window stop being offered. Appointments already booked are NOT cancelled — cancel those yourself so the patients are told.'
            : 'Those hours become bookable again.'
        }
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function RuleDialog({
  open,
  editing,
  draft,
  setDraft,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: boolean;
  draft: typeof BLANK;
  setDraft: React.Dispatch<React.SetStateAction<typeof BLANK>>;
  busy: boolean;
  onClose: () => void;
  onSave: () => void;
}) {
  const [hasBreak, setHasBreak] = React.useState(Boolean(draft.breakStartTime));

  // Re-seed the break toggle each time the dialog opens, from whichever rule
  // is being edited. Compared during render rather than in an effect so the
  // checkbox is already correct on the first paint.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setHasBreak(Boolean(draft.breakStartTime));
  }

  const set = <K extends keyof typeof BLANK>(key: K, value: (typeof BLANK)[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? 'Edit working hours' : 'Add working hours'}
      description="Patients can book any free slot inside this window."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onSave} loading={busy}>
            {editing ? 'Save changes' : 'Add hours'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Day" htmlFor="rule-weekday">
          <Select
            id="rule-weekday"
            value={draft.weekday}
            onChange={(e) => set('weekday', Number(e.target.value))}
          >
            {WEEKDAYS.map((day) => (
              <option key={day.value} value={day.value}>
                {day.label}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Start" htmlFor="rule-start">
            <Input
              id="rule-start"
              type="time"
              value={draft.startTime}
              onChange={(e) => set('startTime', e.target.value)}
            />
          </Field>
          <Field label="End" htmlFor="rule-end">
            <Input
              id="rule-end"
              type="time"
              value={draft.endTime}
              onChange={(e) => set('endTime', e.target.value)}
            />
          </Field>
        </div>

        <Field
          label="Slot length"
          htmlFor="rule-duration"
          hint="How long each consultation is"
        >
          <Select
            id="rule-duration"
            value={draft.slotDurationMinutes}
            onChange={(e) => set('slotDurationMinutes', Number(e.target.value))}
          >
            {SLOT_DURATIONS_MINUTES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minutes
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Consultation type" htmlFor="rule-type">
          <Select
            id="rule-type"
            value={draft.consultationType}
            onChange={(e) =>
              set('consultationType', e.target.value as typeof draft.consultationType)
            }
          >
            <option value="both">In-person and video</option>
            <option value="in_person">In-person only</option>
            <option value="video">Video only</option>
          </Select>
        </Field>

        <Checkbox
          checked={hasBreak}
          onChange={(e) => {
            const on = e.target.checked;
            setHasBreak(on);
            if (!on) {
              setDraft((d) => ({ ...d, breakStartTime: null, breakEndTime: null }));
            } else {
              setDraft((d) => ({
                ...d,
                breakStartTime: d.breakStartTime ?? '13:00',
                breakEndTime: d.breakEndTime ?? '14:00',
              }));
            }
          }}
          label="Include a break"
        />

        {hasBreak && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Break starts" htmlFor="break-start">
              <Input
                id="break-start"
                type="time"
                value={draft.breakStartTime ?? ''}
                onChange={(e) => set('breakStartTime', e.target.value)}
              />
            </Field>
            <Field label="Break ends" htmlFor="break-end">
              <Input
                id="break-end"
                type="time"
                value={draft.breakEndTime ?? ''}
                onChange={(e) => set('breakEndTime', e.target.value)}
              />
            </Field>
          </div>
        )}

        <Checkbox
          checked={draft.isActive}
          onChange={(e) => set('isActive', e.target.checked)}
          label="Active"
          hint="Uncheck to keep the window but stop offering it"
        />
      </div>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */

function ExceptionDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = React.useState('');
  const [isFullDay, setIsFullDay] = React.useState(true);
  const [startTime, setStartTime] = React.useState('09:00');
  const [endTime, setEndTime] = React.useState('13:00');
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Today, in the user's own time zone — toISOString() would be UTC and can
  // forbid a date that is still valid locally.
  const today = React.useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }, []);

  async function save() {
    setBusy(true);
    setError(null);
    const result = await addAvailabilityExceptionAction({
      date,
      isFullDay,
      startTime: isFullDay ? undefined : startTime,
      endTime: isFullDay ? undefined : endTime,
      reason: reason.trim() || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDate('');
    setReason('');
    onSaved();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add time off"
      description="Block a date, or part of one, so it stops being offered."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!date}>
            Add time off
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
        <Field label="Date" htmlFor="exception-date" required>
          <Input
            id="exception-date"
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>

        <Checkbox
          checked={isFullDay}
          onChange={(e) => setIsFullDay(e.target.checked)}
          label="Whole day"
        />

        {!isFullDay && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" htmlFor="exception-start">
              <Input
                id="exception-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </Field>
            <Field label="Until" htmlFor="exception-end">
              <Input
                id="exception-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </Field>
          </div>
        )}

        <Field label="Reason (optional)" htmlFor="exception-reason">
          <Input
            id="exception-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            placeholder="Conference, personal leave, hospital rounds"
          />
        </Field>

        <Alert tone="info">
          Blocking a date does not cancel appointments already booked in it. Cancel those
          separately so the patients are told.
        </Alert>
      </div>
    </Dialog>
  );
}
