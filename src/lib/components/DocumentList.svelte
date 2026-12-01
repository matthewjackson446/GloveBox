<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatTimestamp } from '#lib/format.js';
	import { formatBytes } from '#lib/history.js';
	import type { DocumentRow } from '#lib/types.js';

	let {
		vehicleId,
		documents,
		canEdit = false,
		deleteAction = '?/deleteDocument',
		linkLabel,
		moveToPhotosAction,
		photoTypes = []
	}: {
		vehicleId: number;
		documents: DocumentRow[];
		canEdit?: boolean;
		deleteAction?: string;
		/** Optional: describe what a document is attached to. */
		linkLabel?: (d: DocumentRow) => string | null;
		/** Optional: the form action that moves a photo into the vehicle's photo gallery. */
		moveToPhotosAction?: string;
		/** Image types the gallery takes. */
		photoTypes?: string[];
	} = $props();

	const href = (d: DocumentRow) => `/vehicles/${vehicleId}/documents/${d.id}`;
	const isImage = (d: DocumentRow) => d.mime.startsWith('image/') && d.mime !== 'image/heic';
	const canMove = (d: DocumentRow) => !!moveToPhotosAction && photoTypes.includes(d.mime) && !d.item_id && !d.record_id;
	// On phones the buttons are icons, so the document names get the room.
	const button = 'inline-flex items-center gap-1.5 rounded-lg p-2 text-sm font-medium hover:bg-zinc-100 sm:px-3 sm:py-1.5 dark:hover:bg-zinc-800';
</script>

<ul class="card divide-y divide-zinc-100 dark:divide-zinc-800">
	{#each documents as d (d.id)}
		<li class="flex items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
			<a href={href(d)} target="_blank" rel="noopener" class="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950" aria-hidden="true" tabindex="-1">
				{#if isImage(d)}
					<img src={href(d)} alt="" loading="lazy" class="size-full object-cover" />
				{:else}
					<span class="text-[10px] font-bold text-red-600 dark:text-red-400">{d.mime === 'application/pdf' ? 'PDF' : 'IMG'}</span>
				{/if}
			</a>
			<div class="min-w-0 flex-1">
				<a href={href(d)} target="_blank" rel="noopener" class="block truncate text-sm font-medium hover:text-emerald-700 dark:hover:text-emerald-400">{d.title}</a>
				<p class="truncate text-xs text-zinc-500">
					{formatBytes(d.size)} · {formatTimestamp(d.created_at)}{#if linkLabel?.(d)}{' · '}{linkLabel(d)}{/if}
				</p>
			</div>
			{#if canEdit && canMove(d)}
				<form method="POST" action={moveToPhotosAction} use:enhance>
					<input type="hidden" name="docId" value={d.id} />
					<button class="{button} text-zinc-600 dark:text-zinc-300" title="Move to the vehicle’s photos" aria-label="Move {d.title} to photos">
						<svg viewBox="0 0 20 20" class="size-4" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M1 5.25A2.25 2.25 0 0 1 3.25 3h13.5A2.25 2.25 0 0 1 19 5.25v9.5A2.25 2.25 0 0 1 16.75 17H3.25A2.25 2.25 0 0 1 1 14.75zm1.5 5.81v3.69c0 .41.34.75.75.75h13.5a.75.75 0 0 0 .75-.75v-2.69l-2.22-2.22a.75.75 0 0 0-1.06 0l-1.91 1.91.97.97a.75.75 0 1 1-1.06 1.06l-4.47-4.47a.75.75 0 0 0-1.06 0zM12 7a1 1 0 1 1-2 0 1 1 0 0 1 2 0" clip-rule="evenodd" /></svg>
						<span class="hidden sm:inline">Move to photos</span>
					</button>
				</form>
			{/if}
			<a href="{href(d)}?download" class="{button} text-zinc-600 dark:text-zinc-300" aria-label="Download {d.title}" title="Download">
				<svg viewBox="0 0 20 20" class="size-4" fill="currentColor" aria-hidden="true"><path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.61L6.3 8.24a.75.75 0 1 0-1.1 1.02l4.25 4.5a.75.75 0 0 0 1.1 0l4.25-4.5a.75.75 0 0 0-1.1-1.02l-2.95 3.12z" /><path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25z" /></svg>
				<span class="hidden sm:inline">Download</span>
			</a>
			{#if canEdit}
				<form
					method="POST"
					action={deleteAction}
					use:enhance={({ cancel }) => {
						if (!confirm(`Delete “${d.title}”? This can’t be undone.`)) cancel();
					}}
				>
					<input type="hidden" name="docId" value={d.id} />
					<button class="{button} text-red-600 dark:text-red-400" aria-label="Delete {d.title}" title="Delete">
						<svg viewBox="0 0 20 20" class="size-4" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.44q-1.19.12-2.36.32a.75.75 0 1 0 .26 1.48l.15-.03.84 10.52A2.75 2.75 0 0 0 7.63 19h4.74a2.75 2.75 0 0 0 2.74-2.52l.84-10.52.15.03a.75.75 0 0 0 .26-1.48A41 41 0 0 0 14 4.19v-.44A2.75 2.75 0 0 0 11.25 1zM10 4q1.26 0 2.5.08v-.33c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.33Q8.74 4 10 4M8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06z" clip-rule="evenodd" /></svg>
						<span class="hidden sm:inline">Delete</span>
					</button>
				</form>
			{/if}
		</li>
	{/each}
</ul>
