<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { RECORD_KINDS } from '#lib/history.js';
	import { todayISO } from '#lib/status.js';
	import { formatDate, formatMiles } from '#lib/format.js';
	import { nextService } from '#lib/nextService.js';
	import type { LastService } from '#lib/progress.js';
	import type { DueItem, ServiceRecord } from '#lib/types.js';

	let {
		record,
		values,
		error,
		action,
		cancelHref,
		submitLabel,
		allowUpload = false,
		accept = '',
		service
	}: {
		record?: ServiceRecord;
		values?: Record<string, string>;
		error?: string;
		action?: string;
		cancelHref: string;
		submitLabel: string;
		allowUpload?: boolean;
		accept?: string;
		/** Logging a due service: offers to move the service item on to the next one. */
		service?: { item: Pick<DueItem, 'id' | 'due_date' | 'due_mileage'>; last: LastService | null };
	} = $props();

	const v = (k: keyof ServiceRecord, fallback = '') => values?.[k] ?? (record?.[k] != null ? String(record[k]) : fallback);
	let busy = $state(false);

	// The service's date and mileage drive the suggested next service, until those are edited by hand.
	// Read once: after a failed save the form keeps what was typed rather than resetting.
	const start = untrack(() => ({ date: v('date', todayISO()), mileage: v('mileage'), values }));
	let date = $state(start.date);
	let mileage = $state(start.mileage);
	let rollOn = $state(start.values ? start.values.roll_on === '1' : true);
	let nextDateEdited = $state(!!start.values?.next_due_date);
	let nextMilesEdited = $state(!!start.values?.next_due_mileage);
	let nextDateInput = $state(start.values?.next_due_date ?? '');
	let nextMilesInput = $state(start.values?.next_due_mileage ?? '');

	const parsedMileage = $derived(/^\s*[\d,\s]+\s*$/.test(mileage) ? Number(mileage.replace(/[,\s]/g, '')) : null);
	const suggested = $derived(service && /^\d{4}-\d{2}-\d{2}$/.test(date) ? nextService(service.item, service.last, date, parsedMileage) : null);
	const nextDate = $derived(nextDateEdited ? nextDateInput : (suggested?.due_date ?? ''));
	const nextMiles = $derived(nextMilesEdited ? nextMilesInput : suggested?.due_mileage != null ? suggested.due_mileage.toLocaleString('en-GB') : '');
</script>

<form
	method="POST"
	{action}
	enctype="multipart/form-data"
	class="card space-y-5 p-6"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	}}
>
	{#if error}<p class="alert-error" role="alert">{error}</p>{/if}
	<div class="grid gap-4 sm:grid-cols-2">
		<div>
			<label class="label" for="kind">Type</label>
			<select class="input" id="kind" name="kind" value={v('kind', 'service')}>
				{#each Object.entries(RECORD_KINDS) as [value, label]}<option {value}>{label}</option>{/each}
			</select>
		</div>
		<div>
			<label class="label" for="date">Date</label>
			<input class="input" id="date" name="date" type="date" required max={todayISO()} bind:value={date} />
		</div>
		<div class="sm:col-span-2">
			<label class="label" for="title">What was done</label>
			<input class="input" id="title" name="title" maxlength="120" placeholder="e.g. Full service, front brake pads & discs" value={v('title')} />
		</div>
		<div>
			<label class="label" for="mileage">Mileage</label>
			<input class="input" id="mileage" name="mileage" inputmode="numeric" bind:value={mileage} />
		</div>
		<div>
			<label class="label" for="cost">Cost (£)</label>
			<input class="input" id="cost" name="cost" inputmode="decimal" value={v('cost')} />
		</div>
		<div class="sm:col-span-2">
			<label class="label" for="garage">Garage / who did it</label>
			<input class="input" id="garage" name="garage" maxlength="120" placeholder="e.g. Smith’s Autos, or DIY" value={v('garage')} />
		</div>
		<div class="sm:col-span-2">
			<label class="label" for="notes">Notes</label>
			<textarea class="input min-h-24" id="notes" name="notes" rows="3" placeholder="Parts used, oil grade, advice from the garage…">{v('notes')}</textarea>
		</div>
		{#if allowUpload}
			<div class="sm:col-span-2">
				<label class="label" for="file">Attach receipt or invoice <span class="font-normal text-zinc-400">(optional)</span></label>
				<input class="input file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-1 file:text-sm dark:file:bg-zinc-800" id="file" name="file" type="file" {accept} />
				<p class="mt-1.5 text-xs text-zinc-500">PDF or photo, up to 20 MB.</p>
			</div>
		{/if}
	</div>
	{#if service}
		<input type="hidden" name="service_item" value={service.item.id} />
		<fieldset class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
			<label class="flex items-start gap-3">
				<input type="checkbox" name="roll_on" value="1" bind:checked={rollOn} class="mt-1 size-4 accent-emerald-600" />
				<span>
					<span class="font-medium">Move the next service on</span>
					<span class="block text-sm text-zinc-500 dark:text-zinc-400">
						{#if suggested?.months || suggested?.miles}
							Every {[suggested.months ? `${suggested.months} month${suggested.months === 1 ? '' : 's'}` : null, suggested.miles ? formatMiles(suggested.miles) : null].filter(Boolean).join(' or ')}, as before.
						{/if}
						Its reminders start again from the new date.
					</span>
				</span>
			</label>
			{#if rollOn}
				<div class="mt-4 grid gap-4 sm:grid-cols-2">
					{#if service.item.due_date}
						<div>
							<label class="label" for="next_due_date">Next service due</label>
							<input class="input" id="next_due_date" name="next_due_date" type="date" min={date} value={nextDate} oninput={(e) => ((nextDateEdited = true), (nextDateInput = e.currentTarget.value))} />
							{#if service.item.due_date}<p class="mt-1 text-xs text-zinc-500">Was {formatDate(service.item.due_date)}</p>{/if}
						</div>
					{/if}
					{#if service.item.due_mileage != null}
						<div>
							<label class="label" for="next_due_mileage">Or at mileage</label>
							<input class="input" id="next_due_mileage" name="next_due_mileage" inputmode="numeric" placeholder={parsedMileage == null ? 'Add this service’s mileage first' : 'e.g. 10,000 miles on'} value={nextMiles} oninput={(e) => ((nextMilesEdited = true), (nextMilesInput = e.currentTarget.value))} />
							<p class="mt-1 text-xs text-zinc-500">Was {formatMiles(service.item.due_mileage)}</p>
						</div>
					{/if}
				</div>
			{/if}
		</fieldset>
	{/if}
	<div class="flex justify-end gap-3">
		<a href={cancelHref} class="btn-ghost">Cancel</a>
		<button class="btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
	</div>
</form>
