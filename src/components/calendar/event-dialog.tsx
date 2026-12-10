"use client";

import { addHours, format } from "date-fns";
import { Repeat, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { useConfirm } from "@/components/ui/confirm";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { CalendarEvent, ColorName, Recurrence } from "@/lib/database.types";
import {
  allDayToLocal,
  combineDateTime,
  fromDateKey,
  localKeyToAllDayIso,
  shortDate,
  toDateKey,
  toTimeInput,
  type DateKey,
} from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from "@/lib/queries/events";
import { RECURRENCE_LABELS } from "@/lib/recurrence";
import { newId } from "@/lib/utils";

type Defaults = { date?: DateKey; start?: string };

export function EventDialog({
  open,
  onOpenChange,
  event,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event?: CalendarEvent | null;
  defaults?: Defaults;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <EventForm key={event?.id ?? "new"} event={event ?? null} defaults={defaults} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function initialState(event: CalendarEvent | null, defaults: Defaults | undefined, today: DateKey) {
  if (event) {
    if (event.all_day) {
      const start = allDayToLocal(event.starts_at);
      const end = allDayToLocal(event.ends_at);
      return { date: toDateKey(start), endDate: toDateKey(end), startTime: "09:00", endTime: "10:00", allDay: true };
    }
    const start = new Date(event.starts_at);
    const end = new Date(event.ends_at);
    return { date: toDateKey(start), endDate: toDateKey(end), startTime: toTimeInput(start), endTime: toTimeInput(end), allDay: false };
  }
  const date = defaults?.date ?? today;
  let startTime = defaults?.start;
  if (!startTime) {
    const next = new Date();
    next.setMinutes(0, 0, 0);
    startTime = format(addHours(next, 1), "HH:mm");
  }
  const start = combineDateTime(date, startTime);
  const end = addHours(start, 1);
  return { date, endDate: toDateKey(end), startTime, endTime: toTimeInput(end), allDay: false };
}

function EventForm({ event, defaults, onDone }: { event: CalendarEvent | null; defaults?: Defaults; onDone: () => void }) {
  const today = useToday();
  const confirm = useConfirm();
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const init = initialState(event, defaults, today);

  const [title, setTitle] = useState(event?.title ?? "");
  const [allDay, setAllDay] = useState(init.allDay);
  const [date, setDate] = useState<DateKey>(init.date);
  const [endDate, setEndDate] = useState<DateKey>(init.endDate);
  const [startTime, setStartTime] = useState(init.startTime);
  const [endTime, setEndTime] = useState(init.endTime);
  const [recurrence, setRecurrence] = useState<Recurrence>(event?.recurrence ?? "none");
  const [until, setUntil] = useState<DateKey | null>(event?.recurrence_until ?? null);
  const [color, setColor] = useState<ColorName>(event?.color ?? "blue");
  const [location, setLocation] = useState(event?.location ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [error, setError] = useState<string | null>(null);

  /** Moving the start keeps the event's length, the way calendar apps behave. */
  const changeStart = (nextDate: DateKey, nextTime: string) => {
    if (allDay) {
      const span = Math.max(0, fromDateKey(endDate).getTime() - fromDateKey(date).getTime());
      setDate(nextDate);
      setEndDate(toDateKey(new Date(fromDateKey(nextDate).getTime() + span)));
      return;
    }
    const oldStart = combineDateTime(date, startTime);
    const oldEnd = combineDateTime(endDate, endTime);
    const length = Math.max(15 * 60_000, oldEnd.getTime() - oldStart.getTime());
    const newStart = combineDateTime(nextDate, nextTime);
    const newEnd = new Date(newStart.getTime() + length);
    setDate(nextDate);
    setStartTime(nextTime);
    setEndDate(toDateKey(newEnd));
    setEndTime(toTimeInput(newEnd));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setError("Give the event a title.");
    let starts_at: string;
    let ends_at: string;
    if (allDay) {
      if (endDate < date) return setError("The last day can't be before the first day.");
      starts_at = localKeyToAllDayIso(date);
      ends_at = localKeyToAllDayIso(endDate);
    } else {
      const start = combineDateTime(date, startTime);
      const end = combineDateTime(endDate, endTime);
      if (end <= start) return setError("The event must end after it starts.");
      starts_at = start.toISOString();
      ends_at = end.toISOString();
    }
    if (recurrence !== "none" && until && until < date) return setError("The repeat end date is before the first event.");
    const values = {
      title: t,
      all_day: allDay,
      starts_at,
      ends_at,
      recurrence,
      recurrence_until: recurrence === "none" ? null : until,
      color,
      location: location.trim(),
      description: description.trim(),
    };
    if (event) update.mutate({ id: event.id, patch: values });
    else create.mutate({ id: newId(), ...values });
    onDone();
  };

  const onDelete = async () => {
    if (!event) return;
    const ok = await confirm({
      title: event.recurrence === "none" ? "Delete this event?" : "Delete every occurrence?",
      description: event.recurrence === "none" ? "You can undo right after." : "This repeating event and all of its occurrences are removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    remove.mutate(event);
    onDone();
  };

  return (
    <DialogContent
      title={event ? "Edit event" : "New event"}
      footer={
        <>
          {event ? (
            <Button type="button" variant="danger-ghost" className="mr-auto" onClick={onDelete}>
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="event-form">
            {event ? "Save changes" : "Add event"}
          </Button>
        </>
      }
    >
      <form id="event-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field error={error}>
          <Input
            aria-label="Event title"
            placeholder="Event title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            maxLength={200}
            className="h-12 text-[16px] font-medium"
          />
        </Field>

        <label className="flex items-center justify-between gap-3 rounded-[12px] bg-surface-2/60 px-3 py-2.5">
          <span className="text-sm font-medium">All day</span>
          <Switch checked={allDay} onCheckedChange={setAllDay} aria-label="All day" />
        </label>

        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label={allDay ? "First day" : "Starts"}>
            <DatePicker value={date} onChange={(v) => v && changeStart(v, startTime)} allowClear={false} />
          </Field>
          {!allDay ? (
            <Field label="Time">
              <Input type="time" aria-label="Start time" value={startTime} onChange={(e) => e.target.value && changeStart(date, e.target.value)} className="w-[7.5rem]" />
            </Field>
          ) : null}
          <Field label={allDay ? "Last day" : "Ends"}>
            <DatePicker value={endDate} onChange={(v) => v && setEndDate(v)} allowClear={false} />
          </Field>
          {!allDay ? (
            <Field label="Time">
              <Input type="time" aria-label="End time" value={endTime} onChange={(e) => e.target.value && setEndTime(e.target.value)} className="w-[7.5rem]" />
            </Field>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Repeat">
            <Select
              aria-label="Repeat"
              value={recurrence}
              onValueChange={(v) => setRecurrence(v as Recurrence)}
              options={(Object.keys(RECURRENCE_LABELS) as Recurrence[]).map((r) => ({ value: r, label: RECURRENCE_LABELS[r] }))}
            />
          </Field>
          {recurrence !== "none" ? (
            <Field label="Repeat until">
              <DatePicker value={until} onChange={setUntil} placeholder="Forever" />
            </Field>
          ) : null}
        </div>
        {event && event.recurrence !== "none" ? (
          <p className="flex items-start gap-2 rounded-[10px] bg-accent/8 px-3 py-2 text-[13px] text-ink-2">
            <Repeat className="mt-0.5 size-4 shrink-0 text-accent" />
            Repeating since {shortDate(fromDateKey(init.date), today)}. Changes apply to every occurrence.
          </p>
        ) : null}

        <Field label="Location">
          <Input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} placeholder="Room 204, stadium, online..." />
        </Field>
        <Field label="Notes">
          <Textarea autoGrow value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
      </form>
    </DialogContent>
  );
}
