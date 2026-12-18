import { supabase } from './supabase';
import type { Photo } from './types';

export const PHOTO_BUCKET = 'house-photos';
export const PHOTOS_PER_ROUND = 2;

/** Demo photos are stored as data: links; real ones are files in the bucket. */
export function photoUrl(p: Photo): string {
  if (/^data:/.test(p.path) || !supabase) return p.path;
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(p.path).data.publicUrl;
}

/** The same photos in a mixed-up order that stays put for one seed, even as photos are added. */
export function mixed(photos: Photo[], seed: number): Photo[] {
  const rank = (id: string) => {
    let h = (2166136261 ^ seed) >>> 0;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
    return Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  };
  return photos.map((p) => ({ p, r: rank(p.id) })).sort((a, b) => a.r - b.r || a.p.id.localeCompare(b.p.id)).map((x) => x.p);
}

/** Photos for one trip around the slides (counted from 0): a couple on every Nth trip, working through the whole album. */
export function photosForRound(order: Photo[], round: number, every: number): Photo[] {
  if (!every || !order.length || (round + 1) % every) return [];
  const start = ((round + 1) / every - 1) * PHOTOS_PER_ROUND;
  const out: Photo[] = [];
  for (let i = 0; i < Math.min(PHOTOS_PER_ROUND, order.length); i++) out.push(order[(start + i) % order.length]);
  return out;
}

/** Shrinks a picked photo to TV size. Redrawing it also drops hidden details such as where it was taken. */
export function shrinkPhoto(file: File, max = 1920): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      URL.revokeObjectURL(src);
      if (!g) return reject(new Error(`Couldn't read ${file.name}`));
      g.fillStyle = '#fff'; // transparent PNGs
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      reject(new Error(`Couldn't read ${file.name}`));
    };
    img.src = src;
  });
}

export function toJpeg(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't prepare that photo"))), 'image/jpeg', 0.82));
}
