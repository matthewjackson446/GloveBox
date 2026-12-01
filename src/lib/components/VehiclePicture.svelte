<script lang="ts">
	import { paint } from '#lib/paint.js';
	import type { Picture } from '#lib/pictures.js';

	let {
		picture,
		colour = null,
		vehicleClass = null,
		credit = false,
		class: klass = ''
	}: {
		picture: Picture;
		colour?: string | null;
		vehicleClass?: string | null;
		/** Show the stock photo's author and licence underneath (needed wherever it's shown large). */
		credit?: boolean;
		class?: string;
	} = $props();

	const body = $derived(paint(colour));
	// White and silver cars need a darker outline to stand out from the background.
	const edge = $derived(['#f4f4f5', '#efe6cc', '#c3c7cc', '#d8c8a8'].includes(body) ? '#71717a' : 'rgb(0 0 0 / 0.25)');
	const shape = $derived(vehicleClass === 'van' ? 'van' : vehicleClass === 'motorcycle' ? 'motorcycle' : 'car');
</script>

<figure class="m-0 {klass}">
	<div class="relative aspect-[16/9] overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
		{#if picture.kind === 'outline'}
			<svg viewBox="0 0 200 100" class="absolute inset-0 m-auto h-full w-full p-[8%]" role="img" aria-label="Outline of a {colour?.toLowerCase() ?? ''} {shape}">
				<ellipse cx="100" cy="88" rx="86" ry="4" fill="currentColor" class="text-zinc-300 dark:text-zinc-800" />
				{#if shape === 'car'}
					<path d="M12 70V58q2-9 14-11l28-4 22-19q6-5 18-5h40q11 0 17 7l18 18 14 3q10 2 10 11v10q0 4-4 4h-11a16 16 0 0 0-32 0H62a16 16 0 0 0-32 0H16q-4 0-4-4z" fill={body} stroke={edge} stroke-width="1.5" />
					<path d="M60 44l19-17q4-3 11-3h18v20zm53 0V24h19q8 0 13 5l15 15z" fill="#dbe4ee" stroke={edge} stroke-width="1" />
					<path d="M12 60h180" stroke={edge} stroke-width="1" opacity="0.5" />
					{#each [46, 160] as x (x)}
						<circle cx={x} cy="74" r="12.5" fill="#26282c" />
						<circle cx={x} cy="74" r="5.5" fill="#b9bec5" />
					{/each}
				{:else if shape === 'van'}
					<path d="M8 72V30q0-10 10-10h120q8 0 14 6l24 22 10 2q8 2 8 10v12q0 4-4 4h-12a15 15 0 0 0-30 0H64a15 15 0 0 0-30 0H12q-4 0-4-4z" fill={body} stroke={edge} stroke-width="1.5" />
					<path d="M141 26h7l23 22h-30z" fill="#dbe4ee" stroke={edge} stroke-width="1" />
					<path d="M118 22v54M8 62h186" stroke={edge} stroke-width="1" opacity="0.5" />
					{#each [49, 163] as x (x)}
						<circle cx={x} cy="76" r="12" fill="#26282c" />
						<circle cx={x} cy="76" r="5" fill="#b9bec5" />
					{/each}
				{:else}
					{#each [45, 155] as x (x)}
						<circle cx={x} cy="66" r="19" fill="none" stroke="#26282c" stroke-width="7" />
						<circle cx={x} cy="66" r="4" fill="#b9bec5" />
					{/each}
					<path d="M45 66l47-8M130 28l25 38" stroke="#6b7078" stroke-width="5" stroke-linecap="round" />
					<path d="M82 48h32l6 18-30 2z" fill="#3f4349" />
					<path d="M56 42q16-5 32-1l-2 6-28 1z" fill="#26282c" />
					<path d="M86 42q10-13 32-11l6 12q-14 5-36 5z" fill={body} stroke={edge} stroke-width="1.5" />
					<path d="M38 42l20-3v9l-14 1z" fill={body} stroke={edge} stroke-width="1.5" />
					<path d="M124 32l16-3 4 13-14 2z" fill={body} stroke={edge} stroke-width="1.5" />
					<path d="M120 24l16 2" stroke="#26282c" stroke-width="3" stroke-linecap="round" />
				{/if}
			</svg>
		{:else}
			<img src={picture.src} alt={picture.kind === 'stock' ? `Stock photo of a ${picture.model}` : 'Photo of the vehicle'} loading="lazy" class="size-full object-cover" />
			{#if picture.kind === 'stock'}
				<span class="absolute top-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-white uppercase">Stock photo</span>
			{/if}
		{/if}
	</div>
	{#if credit && picture.kind === 'stock'}
		<figcaption class="mt-1.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
			Stock photo of a {picture.model}, not your vehicle. By {picture.credit.author},
			{#if picture.credit.licenceUrl}<a href={picture.credit.licenceUrl} target="_blank" rel="noopener" class="underline">{picture.credit.licence}</a>{:else}{picture.credit.licence}{/if},
			via <a href={picture.credit.source} target="_blank" rel="noopener" class="underline">Wikimedia Commons</a>.
		</figcaption>
	{/if}
</figure>
