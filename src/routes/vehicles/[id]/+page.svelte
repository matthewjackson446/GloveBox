<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Plate from '#lib/components/Plate.svelte';
	import StatusDot from '#lib/components/StatusDot.svelte';
	import StatusText from '#lib/components/StatusText.svelte';
	import { formatDate, formatMiles, formatMoney, formatTimestamp, telHref, vehicleName, websiteHref } from '#lib/format.js';
	import type { MotDefect } from '#lib/types.js';
	import { CORE_TYPES, ITEM_TYPES, ITEM_TYPE_ORDER, isRenewable, itemTitle } from '#lib/items.js';
	import { compareStates, itemState, todayISO } from '#lib/status.js';
	import DocumentList from '#lib/components/DocumentList.svelte';
	import UploadForm from '#lib/components/UploadForm.svelte';
	import { milesPerYear, projectMileageDate, recordKindLabel } from '#lib/history.js';
	import IntervalBar from '#lib/components/IntervalBar.svelte';
	import AdvisoryList from '#lib/components/AdvisoryList.svelte';
	import EmissionsPanel from '#lib/components/EmissionsPanel.svelte';
	import { monthName } from '#lib/emissions.js';
	import { intervalProgress } from '#lib/progress.js';
	import VehiclePicture from '#lib/components/VehiclePicture.svelte';
	import { shrinkPhoto } from '#lib/shrinkPhoto.js';
	import type { DocumentRow } from '#lib/types.js';

	let { data, form } = $props();

	const v = $derived(data.vehicle);
	const canEdit = $derived(v.role !== 'viewer');
	const isOwner = $derived(v.role === 'owner');

	/** After a LubeLogger import: ?imported=<records>.<readings>.<duplicates> */
	const imported = $derived.by(() => {
		const m = page.url.searchParams.get('imported')?.match(/^(\d+)\.(\d+)\.(\d+)$/);
		return m ? { records: Number(m[1]), readings: Number(m[2]), duplicates: Number(m[3]) } : null;
	});

	let photoBusy = $state(false);
	/** Shrink big phone photos in the browser before uploading, then send the form. */
	async function pickPhotos(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		if (!files.length || photoBusy) return;
		photoBusy = true;
		const dt = new DataTransfer();
		for (const f of files) dt.items.add(await shrinkPhoto(f));
		input.files = dt.files;
		input.form?.requestSubmit();
	}
	const photoSrc = (id: number) => `/vehicles/${v.id}/photo?v=${id}`;

	/** Records are newest first, so this is the latest service. */
	const lastService = $derived(data.records.find((r) => r.kind === 'service') ?? null);
	const items = $derived(
		data.items
			.map((i) => ({ ...i, state: itemState(i, v.mileage), progress: intervalProgress(i, v.mileage, lastService) }))
			.sort((a, b) => compareStates(a.state, b.state))
	);
	const missing = $derived(CORE_TYPES.filter((t) => !items.some((i) => i.type === t)));

	const details = $derived(
		[
			['Make', v.make],
			['Model', v.model],
			['Year', v.year],
			['Colour', v.colour],
			['Fuel', v.fuel_type],
			['Engine', v.engine_cc ? `${v.engine_cc.toLocaleString('en-GB')} cc` : null],
			['First registered', v.first_registered ? monthName(v.first_registered) : null],
			['CO₂', v.co2_emissions != null ? `${v.co2_emissions} g/km` : null],
			['Euro status', v.euro_status],
			['VIN', v.vin],
			['Tyre size', v.tyre_size],
			['Tyre pressures', v.tyre_pressure_front || v.tyre_pressure_rear ? `Front ${v.tyre_pressure_front ?? '—'} · Rear ${v.tyre_pressure_rear ?? '—'}` : null],
			['Oil', v.oil_spec],
			['Locking wheel nut', v.locking_wheel_nut_code],
			['Key code', v.key_code],
			['Bought', v.purchase_date ? `${formatDate(v.purchase_date)}${v.purchase_price != null ? ` for ${formatMoney(v.purchase_price)}` : ''}` : null]
		].filter(([, value]) => value != null && value !== '') as [string, string | number][]
	);

	const border = {
		overdue: 'border-l-red-500',
		soon: 'border-l-amber-400',
		ok: 'border-l-emerald-500',
		none: 'border-l-zinc-300 dark:border-l-zinc-700'
	};

	let editingMileage = $state(false);
	let refreshing = $state(false);
	let showAllTests = $state(false);

	const tests = $derived(
		data.motTests.map((t) => {
			const defects = JSON.parse(t.defects) as MotDefect[];
			return {
				...t,
				passed: /^PASS/i.test(t.result),
				defects,
				advisories: defects.filter((d) => /ADVISORY|MINOR/i.test(d.type)).length,
				failures: defects.filter((d) => !/ADVISORY|MINOR/i.test(d.type)).length
			};
		})
	);
	const visibleTests = $derived(showAllTests ? tests : tests.slice(0, 5));
	const defectStyle = (d: MotDefect) =>
		d.dangerous || /DANGEROUS/i.test(d.type)
			? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
			: /FAIL|MAJOR|PRS/i.test(d.type)
				? 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
				: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';
	const roleLabels = { owner: 'Owner', editor: 'Can edit', viewer: 'Can view' };

	/* Service history, mileage and documents */
	const rate = $derived(milesPerYear(data.mileage));
	const latestReading = $derived(data.mileage[0] ?? null);
	const projected = (target: number) => projectMileageDate(target, v.mileage, latestReading?.date ?? todayISO(), rate);
	let showAllRecords = $state(false);
	const visibleRecords = $derived(showAllRecords ? data.records : data.records.slice(0, 6));
	const recordDocs = (id: number) => data.documents.filter((d) => d.record_id === id);
	const uploadLinks = $derived([
		...data.items.map((i) => ({ value: `item:${i.id}`, label: itemTitle(i) })),
		...data.records.slice(0, 20).map((r) => ({ value: `record:${r.id}`, label: `${r.title} (${formatDate(r.date)})` }))
	]);
	const linkLabel = (d: DocumentRow) => {
		if (d.item_id) {
			const i = data.items.find((x) => x.id === d.item_id);
			return i ? itemTitle(i) : null;
		}
		if (d.record_id) return data.records.find((x) => x.id === d.record_id)?.title ?? null;
		return null;
	};
	const sourceLabel = { manual: 'Updated', service: 'Service', mot: 'MOT' };
	const openAdvisories = $derived(data.advisories.filter((a) => a.status === 'open').length);
	const showAdvisories = $derived(data.advisories.length > 0 || data.motTests.length > 0 || (canEdit && !v.archived));
	const sections = $derived([
		['renewals', 'Renewals'],
		...(showAdvisories ? [['advisories', 'Advisories']] : []),
		['history', 'History'],
		...(data.photos.length ? [['photos', 'Photos']] : []),
		['documents', 'Documents'],
		...(data.motTests.length ? [['mot', 'MOT']] : []),
		['details', 'Details']
	]);
</script>

<svelte:head><title>{v.registration} · Glovebox</title></svelte:head>

<a href="/" class="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">← Dashboard</a>

<header class="mt-3 flex flex-wrap items-start gap-x-6 gap-y-4">
	<div class="w-full shrink-0 sm:w-64">
		<VehiclePicture picture={data.picture} colour={v.colour} vehicleClass={v.vehicle_class} credit />
		{#if canEdit}
			<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
				<form
					method="POST"
					action="?/addPhotos"
					enctype="multipart/form-data"
					use:enhance={() => {
						photoBusy = true;
						return async ({ update }) => {
							await update();
							photoBusy = false;
						};
					}}
				>
					<label class="cursor-pointer text-emerald-700 hover:underline dark:text-emerald-400">
						{photoBusy ? 'Uploading…' : 'Add photos'}
						<!-- Never disabled while busy: a disabled input is left out of the form it submits. -->
						<input id="add-photos" type="file" name="photos" multiple accept={data.photoAccept} class="sr-only" onchange={pickPhotos} />
					</label>
				</form>
				{#if data.photos.length}
					<a href="#photos" class="text-zinc-500 hover:underline">{data.photos.length === 1 ? '1 photo' : `All ${data.photos.length} photos`}</a>
				{:else if data.hasStockPhoto}
					<form method="POST" action="?/stockPhoto" use:enhance>
						<input type="hidden" name="on" value={v.stock_photo ? '0' : '1'} />
						<button class="text-zinc-500 hover:underline">{v.stock_photo ? 'Wrong model? Hide it' : 'Show a stock photo'}</button>
					</form>
				{/if}
			</div>
			{#if form?.photoError}<p class="mt-1 text-sm text-red-600">{form.photoError}</p>{/if}
		{/if}
	</div>
	<div class="min-w-0 flex-1">
		<Plate registration={v.registration} size="lg" />
		<h1 class="mt-3 text-2xl font-semibold tracking-tight">{vehicleName(v)}</h1>
		<div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
			{#if v.nickname && (v.make || v.model)}<span>{[v.make, v.model].filter(Boolean).join(' ')}</span>{/if}
			{#if editingMileage}
				<form
					method="POST"
					action="?/mileage"
					class="flex items-center gap-2"
					use:enhance={() => async ({ update, result }) => {
						await update({ reset: false });
						if (result.type === 'success') editingMileage = false;
					}}
				>
					<!-- svelte-ignore a11y_autofocus -->
					<input class="input w-32 py-1" name="mileage" inputmode="numeric" value={v.mileage ?? ''} autofocus aria-label="Current mileage" />
					<button class="btn-primary px-3 py-1">Save</button>
					<button type="button" class="btn-ghost px-2 py-1" onclick={() => (editingMileage = false)}>Cancel</button>
				</form>
			{:else}
				<span>{v.mileage != null ? formatMiles(v.mileage) : 'Mileage not set'}</span>
				{#if canEdit}<button class="text-emerald-700 hover:underline dark:text-emerald-400" onclick={() => (editingMileage = true)}>Update mileage</button>{/if}
			{/if}
		</div>
		{#if form?.mileageError}<p class="mt-2 text-sm text-red-600">{form.mileageError}</p>{/if}
	</div>
	<div class="flex gap-2">
		<a href="/vehicles/{v.id}/emergency" data-sveltekit-reload class="btn border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-950">
			<svg viewBox="0 0 20 20" class="size-4" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M8.5 3.3a1.7 1.7 0 0 1 3 0l6.3 11.2A1.7 1.7 0 0 1 16.3 17H3.7a1.7 1.7 0 0 1-1.5-2.5zM10 7a.9.9 0 0 0-.9.9v3.2a.9.9 0 1 0 1.8 0V7.9A.9.9 0 0 0 10 7m0 7.6a1 1 0 1 0 0-2 1 1 0 0 0 0 2" clip-rule="evenodd" /></svg>
			Emergency card
		</a>
		<a href="/vehicles/{v.id}/sale-pack" class="btn-secondary" title="A PDF of its history to give a buyer">Sale pack</a>
		{#if canEdit}<a href="/vehicles/{v.id}/edit" class="btn-secondary">Edit</a>{/if}
	</div>
</header>

{#if v.archived}
	<div class="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
		<span class="font-medium">Archived{v.archived_at ? ` on ${formatDate(v.archived_at)}` : ''}{v.archive_note ? `: ${v.archive_note}` : ''}</span>
		<span class="text-zinc-500">No reminders, calendar entries or DVLA checks. History and documents are kept.</span>
		{#if isOwner}
			<form method="POST" action="?/restore" use:enhance class="ml-auto">
				<button class="btn-secondary py-1.5">Restore</button>
			</form>
		{/if}
	</div>
{/if}

{#if data.lookupsEnabled && !v.archived}
	<div class="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
		{#if v.tax_status && v.tax_status !== 'Taxed'}
			<span class="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300">DVLA: {v.tax_status}</span>
		{/if}
		{#if v.mot_status === 'Not valid'}
			<span class="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300">DVLA: no valid MOT</span>
		{/if}
		<span class="text-zinc-500 dark:text-zinc-400">
			{v.synced_at ? `Checked with DVLA/DVSA ${formatTimestamp(v.synced_at)}` : 'Not checked with DVLA/DVSA yet'}{v.auto_sync ? '' : ' · auto-update off'}
		</span>
		{#if canEdit}
			<form
				method="POST"
				action="?/refresh"
				use:enhance={() => {
					refreshing = true;
					return async ({ update }) => {
						await update({ reset: false });
						refreshing = false;
					};
				}}
			>
				<button class="text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-400" disabled={refreshing}>{refreshing ? 'Checking…' : 'Check now'}</button>
			</form>
		{/if}
	</div>
	{#if form && 'refresh' in form && form.refresh}
		{#if form.refresh.changes.length}
			<div class="alert-success mt-3"><ul class="list-disc pl-5">{#each form.refresh.changes as c}<li>{c}</li>{/each}</ul></div>
		{:else if !form.refresh.errors.length}
			<p class="alert-success mt-3">Everything’s already up to date.</p>
		{/if}
		{#if form.refresh.errors.length}<p class="alert-error mt-3">{form.refresh.errors.join(' ')}</p>{/if}
	{:else if v.sync_error}
		<p class="mt-2 text-sm text-amber-700 dark:text-amber-400">Last check had a problem: {v.sync_error}</p>
	{/if}
{/if}

<nav class="mt-6 flex flex-wrap gap-1 border-b border-zinc-200 text-sm dark:border-zinc-800" aria-label="Sections">
	{#each sections as [id, label]}
		<a href="#{id}" class="-mb-px border-b-2 border-transparent px-3 py-2 text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">{label}</a>
	{/each}
</nav>

<!-- Renewals & due dates -->
<section class="mt-8 scroll-mt-20" id="renewals">
	<div class="flex items-center justify-between">
		<h2 class="section-title">Renewals &amp; due dates</h2>
	</div>

	<div class="mt-3 grid gap-3 md:grid-cols-2">
		{#each items as item (item.id)}
			<article class="card border-l-4 p-5 {border[item.state.status]}">
				<div class="flex items-start justify-between gap-3">
					<div>
						<div class="flex items-center gap-2">
							<StatusDot status={item.state.status} />
							<h3 class="font-semibold">{itemTitle(item)}</h3>
						</div>
						<p class="mt-1 text-sm">
							{#if item.due_date}<span class="text-zinc-500 dark:text-zinc-400">{ITEM_TYPES[item.type]?.dueLabel ?? 'Due'} {formatDate(item.due_date)}</span>{/if}
							{#if item.due_mileage != null}<span class="text-zinc-500 dark:text-zinc-400">{item.due_date ? ' or at ' : 'At '}{formatMiles(item.due_mileage)}</span>{/if}
						</p>
						<StatusText state={item.state} />
						{#if item.due_mileage != null && projected(item.due_mileage)}
							<p class="mt-0.5 text-xs text-zinc-500">Around {formatDate(projected(item.due_mileage))} at your usual {rate?.toLocaleString('en-GB')} miles a year</p>
						{/if}
						{#if item.type === 'mot' && openAdvisories}
							<a href="#advisories" class="mt-0.5 block text-xs font-medium text-amber-700 hover:underline dark:text-amber-400">
								{openAdvisories} open advisor{openAdvisories === 1 ? 'y' : 'ies'} from the last MOT
							</a>
						{/if}
					</div>
					{#if canEdit}
						<div class="-mt-1 -mr-2 flex shrink-0">
							{#if isRenewable(item.type)}<a href="/vehicles/{v.id}/items/{item.id}/renew" class="btn-ghost px-3 py-1.5">Renew</a>{/if}
							{#if item.type === 'service'}<a href="/vehicles/{v.id}/history/new?service={item.id}" class="btn-ghost px-3 py-1.5" title="Log this service and move the next one on">Log it</a>{/if}
							<a href="/vehicles/{v.id}/items/{item.id}" class="btn-ghost px-3 py-1.5">Edit</a>
						</div>
					{/if}
				</div>
				{#if item.progress}<IntervalBar progress={item.progress} status={item.state.status} class="mt-3" />{/if}

				{#if item.provider || item.reference || item.phone || item.emergency_phone || item.cost != null || item.website}
					<dl class="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-4 text-sm dark:border-zinc-800">
						{#if item.provider}<dt class="text-zinc-500">{ITEM_TYPES[item.type]?.fields.provider ?? 'Provider'}</dt><dd>{item.provider}</dd>{/if}
						{#if item.reference}<dt class="text-zinc-500">{ITEM_TYPES[item.type]?.fields.reference ?? 'Reference'}</dt><dd class="font-mono text-[13px] select-all">{item.reference}</dd>{/if}
						{#if item.emergency_phone}<dt class="text-zinc-500">{ITEM_TYPES[item.type]?.fields.emergency_phone ?? 'Emergency'}</dt><dd><a class="font-medium text-red-700 hover:underline dark:text-red-400" href={telHref(item.emergency_phone)}>{item.emergency_phone}</a></dd>{/if}
						{#if item.phone}<dt class="text-zinc-500">{ITEM_TYPES[item.type]?.fields.phone ?? 'Phone'}</dt><dd><a class="text-emerald-700 hover:underline dark:text-emerald-400" href={telHref(item.phone)}>{item.phone}</a></dd>{/if}
						{#if item.website}<dt class="text-zinc-500">Website</dt><dd class="truncate"><a class="text-emerald-700 hover:underline dark:text-emerald-400" href={websiteHref(item.website)} target="_blank" rel="noopener noreferrer">{item.website.replace(/^https?:\/\//, '')}</a></dd>{/if}
						{#if item.cost != null}<dt class="text-zinc-500">{(ITEM_TYPES[item.type]?.fields.cost ?? 'Cost').replace(/ \(£.*\)/, '')}</dt><dd>{formatMoney(item.cost)}</dd>{/if}
						{#if item.excess != null}<dt class="text-zinc-500">Excess</dt><dd>{formatMoney(item.excess)}</dd>{/if}
					</dl>
				{/if}
				{#if item.notes}<p class="mt-3 text-sm whitespace-pre-line text-zinc-600 dark:text-zinc-400">{item.notes}</p>{/if}
			</article>
		{/each}

		{#if canEdit && !v.archived}
			{#each missing as t (t)}
				<a href="/vehicles/{v.id}/items/new?type={t}" class="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-300 p-5 text-sm font-medium text-zinc-500 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-zinc-700 dark:hover:border-emerald-500 dark:hover:text-emerald-400">
					+ Add {ITEM_TYPES[t].label}
				</a>
			{/each}
		{/if}
	</div>

	{#if canEdit}
		<div class="mt-4 flex flex-wrap items-center gap-2 text-sm">
			<span class="text-zinc-500">Add:</span>
			{#each ITEM_TYPE_ORDER.filter((t) => !missing.includes(t as (typeof missing)[number])) as t}
				<a href="/vehicles/{v.id}/items/new?type={t}" class="rounded-full border border-zinc-300 px-3 py-1 text-zinc-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-emerald-400">{ITEM_TYPES[t].label}</a>
			{/each}
		</div>
	{/if}
</section>

<!-- MOT advisories -->
{#if showAdvisories}
	<section class="mt-12 scroll-mt-20" id="advisories">
		<AdvisoryList
			advisories={data.advisories}
			canEdit={canEdit && !v.archived}
			hasMotHistory={data.motTests.length > 0}
			error={form?.advisoryError ?? null}
		/>
	</section>
{/if}

<!-- Service history -->
<section class="mt-12 scroll-mt-20" id="history">
	{#if imported}
		<p class="alert-success mb-4" role="status">
			{#if !imported.records && !imported.readings}
				Nothing new to import: all {imported.duplicates} entries were already here.
			{:else}
				Imported {imported.records} history entr{imported.records === 1 ? 'y' : 'ies'} and {imported.readings} mileage reading{imported.readings === 1 ? '' : 's'}{imported.duplicates ? `. ${imported.duplicates} were already here, so they were skipped` : ''}.
			{/if}
		</p>
	{/if}
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h2 class="section-title">Service history</h2>
			{#if data.spending.allTime > 0}
				<p class="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
					{formatMoney(data.spending.lastYear)} in the last 12 months · {formatMoney(data.spending.allTime)} in total
				</p>
			{/if}
		</div>
		{#if canEdit}
			<div class="flex flex-wrap gap-2">
				<a href="/vehicles/{v.id}/import" class="btn-ghost" title="Bring this vehicle’s history across from LubeLogger CSV exports">Import</a>
				<a href="/vehicles/{v.id}/history/new" class="btn-secondary">+ Add work</a>
			</div>
		{/if}
	</div>
	{#if data.records.length}
		<ol class="card mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
			{#each visibleRecords as r (r.id)}
				<li class="flex gap-4 px-5 py-3">
					<div class="w-24 shrink-0 text-sm">
						<p class="font-medium">{formatDate(r.date)}</p>
						{#if r.mileage != null}<p class="text-xs text-zinc-500">{formatMiles(r.mileage)}</p>{/if}
					</div>
					<div class="min-w-0 flex-1">
						<p class="text-sm font-medium">
							{r.title}
							{#if r.title !== recordKindLabel(r.kind)}<span class="ml-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 uppercase dark:bg-zinc-800 dark:text-zinc-400">{recordKindLabel(r.kind)}</span>{/if}
						</p>
						<p class="text-xs text-zinc-500">
							{[r.garage, r.cost != null ? formatMoney(r.cost) : null].filter(Boolean).join(' · ')}
							{#each recordDocs(r.id) as d}{' · '}<a class="text-emerald-700 hover:underline dark:text-emerald-400" href="/vehicles/{v.id}/documents/{d.id}" target="_blank" rel="noopener">📎 {d.title}</a>{/each}
						</p>
						{#if r.notes}<p class="mt-1 text-sm whitespace-pre-line text-zinc-600 dark:text-zinc-400">{r.notes}</p>{/if}
					</div>
					{#if canEdit}<a href="/vehicles/{v.id}/history/{r.id}" class="btn-ghost h-fit px-3 py-1.5">Edit</a>{/if}
				</li>
			{/each}
		</ol>
		{#if data.records.length > 6}
			<button class="mt-2 text-sm text-emerald-700 hover:underline dark:text-emerald-400" onclick={() => (showAllRecords = !showAllRecords)}>
				{showAllRecords ? 'Show fewer' : `Show all ${data.records.length} entries`}
			</button>
		{/if}
	{:else}
		<p class="card mt-3 p-5 text-sm text-zinc-500">
			Nothing recorded yet. Log services, repairs and new tyres here to build a full history, which is handy when you sell.
		</p>
	{/if}

	{#if data.mileage.length}
		<details class="card group mt-4">
			<summary class="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm select-none">
				<span class="font-medium">Mileage</span>
				<span class="text-zinc-500">{formatMiles(v.mileage)}{#if rate}{' · about '}{rate.toLocaleString('en-GB')} miles a year{/if}</span>
				<span class="ml-auto text-xs text-zinc-400 group-open:hidden">{data.mileage.length} reading{data.mileage.length === 1 ? '' : 's'}</span>
			</summary>
			<ul class="grid gap-x-8 px-5 pb-4 text-sm sm:grid-cols-2">
				{#each data.mileage.slice(0, 20) as m}
					<li class="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
						<span class="text-zinc-500">{formatDate(m.date)} · {sourceLabel[m.source]}</span>
						<span class="font-medium tabular-nums">{m.mileage.toLocaleString('en-GB')}</span>
					</li>
				{/each}
			</ul>
		</details>
	{/if}
</section>

<!-- Photos -->
{#if data.photos.length}
	<section class="mt-12 scroll-mt-20" id="photos">
		<div class="flex flex-wrap items-end justify-between gap-3">
			<div>
				<h2 class="section-title">Photos</h2>
				<p class="mt-1 text-sm text-zinc-500 dark:text-zinc-400">The default photo is the one on the dashboard and the sale pack.</p>
			</div>
			{#if canEdit}<label for="add-photos" class="btn-secondary cursor-pointer">+ Add photos</label>{/if}
		</div>
		<ul class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
			{#each data.photos as p (p.id)}
				{@const isDefault = p.id === v.photo_document_id}
				<li class="group relative overflow-hidden rounded-xl border bg-zinc-100 dark:bg-zinc-900 {isDefault ? 'border-emerald-500 ring-2 ring-emerald-500/40' : 'border-zinc-200 dark:border-zinc-800'}">
					<a href={photoSrc(p.id)} target="_blank" rel="noopener" class="block aspect-[4/3]" aria-label="Open photo {formatTimestamp(p.created_at)}">
						<img src={photoSrc(p.id)} alt="" loading="lazy" class="size-full object-cover" />
					</a>
					{#if isDefault}<span class="absolute top-2 left-2 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase">Default</span>{/if}
					{#if canEdit}
						<div class="flex items-center justify-between gap-1 border-t border-zinc-200 bg-white px-2 py-1 dark:border-zinc-800 dark:bg-zinc-950">
							{#if isDefault}
								<span class="px-1 text-xs text-zinc-500">{formatTimestamp(p.created_at)}</span>
							{:else}
								<form method="POST" action="?/defaultPhoto" use:enhance>
									<input type="hidden" name="docId" value={p.id} />
									<button class="rounded px-1.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950">Make default</button>
								</form>
							{/if}
							<form
								method="POST"
								action="?/deletePhoto"
								use:enhance={({ cancel }) => {
									if (!confirm(isDefault && data.photos.length > 1 ? 'Delete this photo? The newest other photo becomes the default.' : 'Delete this photo? This can’t be undone.')) cancel();
								}}
							>
								<input type="hidden" name="docId" value={p.id} />
								<button class="rounded px-1.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950" aria-label="Delete photo">Delete</button>
							</form>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<!-- Documents -->
<section class="mt-12 scroll-mt-20" id="documents">
	<h2 class="section-title">Documents</h2>
	{#if data.documents.length}
		<div class="mt-3"><DocumentList vehicleId={v.id} documents={data.documents} {canEdit} {linkLabel} moveToPhotosAction="?/moveToPhotos" photoTypes={data.photoTypes} /></div>
	{:else if !canEdit}
		<p class="card mt-3 p-5 text-sm text-zinc-500">No documents uploaded.</p>
	{/if}
	{#if canEdit}
		<div class="mt-3">
			<UploadForm
				accept={data.accept}
				links={uploadLinks}
				error={form && 'uploadError' in form ? form.uploadError : undefined}
				success={form && 'uploadSuccess' in form ? form.uploadSuccess : undefined}
			/>
		</div>
	{/if}
</section>

<!-- Clean air zones and road tax band -->
<section class="mt-12 scroll-mt-20" id="emissions">
	<h2 class="section-title">Clean air zones and road tax</h2>
	<div class="mt-3">
		<EmissionsPanel vehicle={v} taxPaid={data.items.find((i) => i.type === 'tax')?.cost ?? null} canEdit={canEdit && !v.archived} />
	</div>
</section>

<!-- Vehicle details -->
<section class="mt-12 scroll-mt-20" id="details">
	<h2 class="section-title">Details</h2>
	<div class="card mt-3 p-5">
		{#if details.length}
			<dl class="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
				{#each details as [label, value]}
					<div class="flex justify-between gap-4 border-b border-zinc-100 pb-2 dark:border-zinc-800">
						<dt class="text-zinc-500 dark:text-zinc-400">{label}</dt>
						<dd class="text-right font-medium">{value}</dd>
					</div>
				{/each}
			</dl>
		{:else}
			<p class="text-sm text-zinc-500">No details yet. {#if canEdit}<a href="/vehicles/{v.id}/edit" class="text-emerald-700 hover:underline dark:text-emerald-400">Add some</a>{/if}</p>
		{/if}
		{#if v.notes}<p class="mt-4 text-sm whitespace-pre-line text-zinc-600 dark:text-zinc-400">{v.notes}</p>{/if}
	</div>
</section>

<!-- MOT history (from DVSA) -->
{#if tests.length}
	<section class="mt-12 scroll-mt-20" id="mot">
		<h2 class="section-title">MOT history</h2>
		<ul class="card mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
			{#each visibleTests as t (t.id)}
				<li>
					<details class="group">
						<summary class="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 select-none hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
							<span class="w-28 text-sm font-medium">{formatDate(t.completed_at.slice(0, 10))}</span>
							<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold {t.passed ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'}">{t.passed ? 'Pass' : 'Fail'}</span>
							<span class="text-sm text-zinc-500 dark:text-zinc-400">{t.odometer != null ? `${t.odometer.toLocaleString('en-GB')} ${t.odometer_unit?.toUpperCase().startsWith('K') ? 'km' : 'mi'}` : 'Mileage not recorded'}</span>
							<span class="ml-auto text-xs text-zinc-500">
								{#if t.failures}<span class="text-red-600 dark:text-red-400">{t.failures} fail{t.failures === 1 ? '' : 's'}</span>{#if t.advisories}{' · '}{/if}{/if}
								{#if t.advisories}{t.advisories} advisor{t.advisories === 1 ? 'y' : 'ies'}{/if}
								{#if !t.defects.length}No advisories{/if}
							</span>
						</summary>
						<div class="px-5 pb-4 text-sm">
							{#if t.expiry_date}<p class="text-zinc-500">Valid until {formatDate(t.expiry_date)} · Test no. {t.test_number}</p>{/if}
							{#if t.defects.length}
								<ul class="mt-2 space-y-1.5">
									{#each t.defects as d}
										<li class="flex gap-2">
											<span class="h-fit shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase {defectStyle(d)}">{d.dangerous ? 'Dangerous' : d.type.toLowerCase()}</span>
											<span>{d.text}</span>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					</details>
				</li>
			{/each}
		</ul>
		{#if tests.length > 5}
			<button class="mt-2 text-sm text-emerald-700 hover:underline dark:text-emerald-400" onclick={() => (showAllTests = !showAllTests)}>
				{showAllTests ? 'Show fewer' : `Show all ${tests.length} tests`}
			</button>
		{/if}
	</section>
{/if}

<!-- Sharing -->
{#if isOwner}
	<section class="mt-12">
		<h2 class="section-title">Shared with</h2>
		<div class="card mt-3 p-5">
			{#if form?.shareError}<p class="alert-error mb-4">{form.shareError}</p>{/if}
			{#if form?.shareSuccess}<p class="alert-success mb-4">{form.shareSuccess}</p>{/if}
			<ul class="divide-y divide-zinc-100 dark:divide-zinc-800">
				{#each data.members as m (m.user_id)}
					<li class="flex flex-wrap items-center gap-3 py-2.5">
						<div class="min-w-0 flex-1">
							<p class="text-sm font-medium">{m.name}{#if m.user_id === data.user?.id}<span class="font-normal text-zinc-500"> (you)</span>{/if}</p>
							<p class="truncate text-xs text-zinc-500">{m.email}</p>
						</div>
						{#if m.user_id === data.user?.id}
							<span class="text-sm text-zinc-500">{roleLabels[m.role]}</span>
						{:else}
							<form method="POST" action="?/setRole" use:enhance>
								<input type="hidden" name="userId" value={m.user_id} />
								<select name="role" class="input w-auto py-1.5" value={m.role} onchange={(e) => e.currentTarget.form?.requestSubmit()} aria-label="Access for {m.name}">
									{#each Object.entries(roleLabels) as [value, label]}<option {value}>{label}</option>{/each}
								</select>
							</form>
							<form method="POST" action="?/unshare" use:enhance>
								<input type="hidden" name="userId" value={m.user_id} />
								<button class="btn-ghost px-3 py-1.5 text-red-600 dark:text-red-400">Remove</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
			<form method="POST" action="?/share" use:enhance class="mt-4 flex flex-wrap gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
				<input class="input min-w-48 flex-1" name="email" type="email" placeholder="Their Glovebox email" required aria-label="Email to share with" />
				<select name="role" class="input w-auto" aria-label="Access level">
					<option value="viewer">Can view</option>
					<option value="editor">Can edit</option>
					<option value="owner">Owner</option>
				</select>
				<button class="btn-secondary">Share</button>
			</form>
		</div>
	</section>
{/if}
