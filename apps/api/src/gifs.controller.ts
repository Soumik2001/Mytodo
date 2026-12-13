import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  PayloadTooLargeException,
  Post,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CurrentUser, type AuthUser } from './auth/auth.guard.js';
import { Db } from './db.js';
import { UPLOAD_DIR } from './files.service.js';
import { text } from './validate.js';

const GIPHY = 'https://api.giphy.com/v1/gifs';
const MAX_GIF_BYTES = 15 * 1024 * 1024;

type Rendition = { url?: string; width?: string; height?: string };
type GiphyGif = { id: string; title?: string; images?: Record<string, Rendition | undefined> };

/**
 * GIF search for chat, through GIPHY. The key stays on the server and searches are made from
 * here, so GIPHY never sees who is searching. A chosen GIF is downloaded and stored like any
 * uploaded file, so the people who receive it load it from this server, not from GIPHY.
 */
@Controller('gifs')
export class GifsController {
  constructor(private readonly db: Db) {}

  private key() {
    const key = process.env.GIPHY_API_KEY;
    if (!key) {
      throw new ServiceUnavailableException(
        'GIF search is not set up. Add a free GIPHY API key as GIPHY_API_KEY in apps/api/.env and restart the API.',
      );
    }
    return key;
  }

  private async giphy<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `${GIPHY}${path}?${new URLSearchParams({ api_key: this.key(), ...params })}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res?.ok) {
      throw new BadGatewayException(
        res?.status === 401 || res?.status === 403
          ? 'GIPHY did not accept the API key. Check GIPHY_API_KEY in apps/api/.env.'
          : 'GIF search is not answering right now. Try again in a moment.',
      );
    }
    return (await res.json()) as T;
  }

  /** Search results, or what is trending when there is no search text. */
  @Get()
  async search(@Query('q') q = '') {
    const query = q.trim().slice(0, 50);
    const { data } = await this.giphy<{ data: GiphyGif[] }>(query ? '/search' : '/trending', {
      limit: '24',
      rating: 'pg', // keeps results suitable for a workplace
      ...(query ? { q: query } : {}),
    });
    return data
      .map((gif) => {
        const preview = gif.images?.fixed_width_small ?? gif.images?.fixed_width;
        return { id: gif.id, title: gif.title ?? '', preview: preview?.url, width: Number(preview?.width), height: Number(preview?.height) };
      })
      .filter((gif) => gif.preview);
  }

  /** Downloads one GIF into the uploads folder and returns it as a file, ready to attach to a message. */
  @Post(':id/save')
  @HttpCode(200)
  async save(@CurrentUser() user: AuthUser, @Param('id') idParam: string) {
    const id = text(idParam, 'GIF id', 64);
    if (!/^[A-Za-z0-9]+$/.test(id)) throw new BadRequestException('That GIF id is not valid');
    const { data } = await this.giphy<{ data: GiphyGif }>(`/${id}`, {});
    // "downsized" is GIPHY's under-2 MB version; fall back to the original for small GIFs that have none.
    const source = data?.images?.downsized?.url ?? data?.images?.original?.url;
    // The address comes from GIPHY's own answer, and is still checked before the server fetches it.
    const url = source ? new URL(source) : null;
    if (!url || url.protocol !== 'https:' || !url.hostname.endsWith('.giphy.com')) {
      throw new BadGatewayException('GIPHY did not return a usable GIF');
    }

    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!res?.ok) throw new BadGatewayException('The GIF could not be downloaded');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_GIF_BYTES) throw new PayloadTooLargeException('That GIF is too large');

    const storedName = randomBytes(16).toString('hex');
    await writeFile(join(UPLOAD_DIR, storedName), bytes);
    const name = `${(data.title || 'GIF').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'GIF'}.gif`;
    const result = await this.db.run(
      "INSERT INTO files (team_id, uploader_id, stored_name, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, 'image/gif', ?)",
      [user.teamId, user.id, storedName, name, bytes.length],
    );
    return { id: result.insertId, name, mime: 'image/gif', size: bytes.length };
  }
}
