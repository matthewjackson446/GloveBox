<script lang="ts">
	import { enhance } from '$app/forms';
	import Plate from '#lib/components/Plate.svelte';
	import { formatDate, formatMiles, formatMoney } from '#lib/format.js';
	import { recordKindLabel } from '#lib/history.js';

	let { data, form } = $props();

	let busy = $state(false);
	let previewButton: HTMLButtonElement;
	/** Re-run the preview whenever a file or an option changes. */
	const refresh = (e: Event) => (e.currentTarget as HTMLElement).closest('form')?.requestSubmit(previewButton);

	const preview = $derived(form && 'preview' in form ? form.preview : null);
	const guessed = $derived(preview?.files.some((f) => f.dateGuessed) ?? false);
	const TYPE: Record<string, string> = {
		generic: 'Service, repair or upgrade records',
		tax: 'Tax records',
		odometer: 'Odometer readings',
		gas: 'Fuel records',
		supply: 'Supplies',
		plan: 'Planner',
		equipment: 'Equipment'
	};
</script>

<svelte:head><title>Import from LubeLogger · {data.vehicle.registration} · Glovebox</title></svelte:head>

<div class="mx-auto max-w-3xl">
	<a href="/vehicles/{data.vehicle.id}#history" class="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">← Back</a>
	<div class="mt-2 mb-2 flex items-center gap-3">
		<h1 class="text-2xl font-semibold tracking-tight">Import from LubeLogger</h1>
		<Plate registration={data.vehicle.registration} />
	</div>
	<p class="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
		Bring this vehicle’s history across from LubeLogger. In LubeLogger, open the vehicle, and on its Service, Repair, Upgrade, Odometer and Tax tabs use
		<strong>Export</strong> to download a CSV of each. Then add them here. Nothing is saved until you press Import, and importing the same file twice won’t duplicate anything.
	</p>

	<form
		method="POST"
		action="?/preview"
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
		{#if form?.error}<p class="alert-error" role="alert">{form.error}</p>{/if}

		<div>
			<label class="label" for="files">LubeLogger CSV files</label>
			<input class="input file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-1 file:text-sm dark:file:bg-zinc-800" id="files" name="files" type="file" accept=".csv,text/csv" multiple required onchange={refresh} />
			<p class="mt-1.5 text-xs text-zinc-500">You can pick several at once. Fuel, supplies, planner and equipment exports are skipped.</p>
		</div>

		<div class="grid gap-4 sm:grid-cols-2">
			<div>
				<label class="label" for="dateOrder">Dates like 01/03/2025 mean</label>
				<select class="input" id="dateOrder" name="dateOrder" onchange={refresh}>
					<option value="dmy">1 March 2025 (UK)</option>
					<option value="mdy">January 3, 2025 (US)</option>
				</select>
				<p class="mt-1 text-xs text-zinc-500">Only used where a file’s dates could be read either way.</p>
			</div>
			<div>
				<label class="label" for="units">LubeLogger’s distances are in</label>
				<select class="input" id="units" name="units" onchange={refresh}>
					<option value="miles">Miles</option>
					<option value="km">Kilometres (converted to miles)</option>
				</select>
			</div>
		</div>

		{#if preview}
			<div class="space-y-3 border-t border-zinc-100 pt-5 dark:border-zinc-800">
				<h2 class="section-title">What will be imported</h2>
				{#if guessed}
					<p class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
						Some dates could be read either way. Check the dates below look right, and change “Dates like 01/03/2025 mean” if not.
					</p>
				{/if}
				<ul class="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
					{#each preview.files as f, i (i)}
						<li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
							<div class="min-w-0 flex-1">
								<p class="truncate font-medium">{f.name}</p>
								<p class="text-xs text-zinc-500">
									{#if f.skipped}{f.skipped}{:else}{f.type ? TYPE[f.type] : ''} · {f.imported} of {f.rows} rows{#if f.dateOrder}{' · '}dates read as {f.dateOrder === 'dmy' ? 'day/month' : 'month/day'}{f.dateGuessed ? ' (guessed)' : ''}{/if}{/if}
								</p>
								{#each f.problems.slice(0, 3) as p (p)}<p class="text-xs text-red-600 dark:text-red-400">{p}</p>{/each}
								{#if f.problems.length > 3}<p class="text-xs text-red-600 dark:text-red-400">…and {f.problems.length - 3} more</p>{/if}
							</div>
							{#if f.type === 'generic'}
								<label class="flex items-center gap-2 text-xs text-zinc-500">
									These are
									<select class="input w-auto py-1 text-sm" name="kind_{i}" value={f.kind} onchange={refresh}>
										<option value="service">Services</option>
										<option value="repair">Repairs</option>
										<option value="upgrade">Upgrades</option>
									</select>
								</label>
							{/if}
						</li>
					{/each}
				</ul>

				{#if preview.sample.length}
					<table class="w-full text-sm">
						<thead class="text-left text-xs text-zinc-500"><tr><th class="py-1 font-medium">Date</th><th class="font-medium">Work</th><th class="text-right font-medium">Mileage</th><th class="text-right font-medium">Cost</th></tr></thead>
						<tbody class="divide-y divide-zinc-100 dark:divide-zinc-800">
							{#each preview.sample as r, i (i)}
								<tr>
									<td class="py-1.5 whitespace-nowrap">{formatDate(r.date)}</td>
									<td class="truncate">{r.title} <span class="text-xs text-zinc-500">· {recordKindLabel(r.kind)}</span></td>
									<td class="text-right whitespace-nowrap">{r.mileage != null ? formatMiles(r.mileage) : ''}</td>
									<td class="text-right whitespace-nowrap">{r.cost != null ? formatMoney(r.cost) : ''}</td>
								</tr>
							{/each}
						</tbody>
					</table>
					{#if preview.records > preview.sample.length}<p class="text-xs text-zinc-500">The {preview.sample.length} most recent of {preview.records} entries.</p>{/if}
				{/if}
			</div>
		{/if}

		<div class="flex flex-wrap items-center justify-end gap-3">
			<a href="/vehicles/{data.vehicle.id}#history" class="btn-ghost">Cancel</a>
			<button bind:this={previewButton} class="btn-secondary" disabled={busy}>{busy ? 'Reading…' : preview ? 'Update preview' : 'Preview'}</button>
			{#if preview && (preview.records || preview.readings)}
				<button class="btn-primary" formaction="?/import" disabled={busy}>
					Import {[preview.records ? `${preview.records} history entr${preview.records === 1 ? 'y' : 'ies'}` : null, preview.readings ? `${preview.readings} mileage reading${preview.readings === 1 ? '' : 's'}` : null].filter(Boolean).join(' and ')}
				</button>
			{/if}
		</div>
	</form>
</div>
