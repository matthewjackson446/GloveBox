/**
 * Phone photos are often 3–6 MB. Scale them down in the browser before uploading,
 * so the dashboard isn't loading full-size photos for every vehicle.
 * Returns the original file if it's already small, or if the browser can't decode it.
 */
export async function shrinkPhoto(file: File, maxSide = 1600, quality = 0.85): Promise<File> {
	if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400_000) return file;
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		return file;
	}
	const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
	if (!blob || blob.size >= file.size) return file;
	return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}
