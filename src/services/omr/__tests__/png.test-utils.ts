import { crc32, deflateSync, inflateSync } from 'node:zlib';

export interface RgbaImage {
	width: number;
	height: number;
	data: Uint8ClampedArray;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paeth(a: number, b: number, c: number): number {
	const p = a + b - c;
	const pa = Math.abs(p - a);
	const pb = Math.abs(p - b);
	const pc = Math.abs(p - c);
	if (pa <= pb && pa <= pc) return a;
	return pb <= pc ? b : c;
}

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG (enough for test fixtures) */
export function decodePng(file: Buffer): RgbaImage {
	if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG file');
	let offset = 8;
	let width = 0;
	let height = 0;
	let colorType = 0;
	const chunks: Buffer[] = [];

	while (offset < file.length) {
		const length = file.readUInt32BE(offset);
		const type = file.toString('ascii', offset + 4, offset + 8);
		const body = file.subarray(offset + 8, offset + 8 + length);
		if (type === 'IHDR') {
			width = body.readUInt32BE(0);
			height = body.readUInt32BE(4);
			const bitDepth = body[8];
			colorType = body[9] ?? 0;
			const interlace = body[12];
			if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
				throw new Error('Only 8-bit non-interlaced RGB/RGBA PNG is supported');
			}
		} else if (type === 'IDAT') {
			chunks.push(body);
		} else if (type === 'IEND') {
			break;
		}
		offset += 12 + length;
	}

	const channels = colorType === 6 ? 4 : 3;
	const stride = width * channels;
	const raw = inflateSync(Buffer.concat(chunks));
	const pixels = new Uint8Array(height * stride);

	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)] ?? 0;
		const src = y * (stride + 1) + 1;
		const dst = y * stride;
		for (let i = 0; i < stride; i++) {
			const x = raw[src + i] ?? 0;
			const a = i >= channels ? (pixels[dst + i - channels] ?? 0) : 0;
			const b = y > 0 ? (pixels[dst - stride + i] ?? 0) : 0;
			const c = y > 0 && i >= channels ? (pixels[dst - stride + i - channels] ?? 0) : 0;
			let value = x;
			if (filter === 1) value = x + a;
			else if (filter === 2) value = x + b;
			else if (filter === 3) value = x + Math.floor((a + b) / 2);
			else if (filter === 4) value = x + paeth(a, b, c);
			pixels[dst + i] = value & 0xff;
		}
	}

	const data = new Uint8ClampedArray(width * height * 4);
	for (let p = 0, q = 0; p < width * height; p++, q += channels) {
		data[p * 4] = pixels[q] ?? 0;
		data[p * 4 + 1] = pixels[q + 1] ?? 0;
		data[p * 4 + 2] = pixels[q + 2] ?? 0;
		data[p * 4 + 3] = channels === 4 ? (pixels[q + 3] ?? 255) : 255;
	}
	return { width, height, data };
}

function chunk(type: string, body: Buffer): Buffer {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(body.length, 0);
	head.write(type, 4, 'ascii');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
	return Buffer.concat([head, body, crc]);
}

/** Encodes RGBA pixels as a PNG (no filtering; only for debug output) */
export function encodePng(image: RgbaImage): Buffer {
	const { width, height, data } = image;
	const raw = Buffer.alloc(height * (width * 4 + 1));
	for (let y = 0; y < height; y++) {
		raw[y * (width * 4 + 1)] = 0;
		for (let i = 0; i < width * 4; i++)
			raw[y * (width * 4 + 1) + 1 + i] = data[y * width * 4 + i] ?? 0;
	}
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8;
	ihdr[9] = 6;
	return Buffer.concat([
		SIGNATURE,
		chunk('IHDR', ihdr),
		chunk('IDAT', deflateSync(raw)),
		chunk('IEND', Buffer.alloc(0)),
	]);
}
