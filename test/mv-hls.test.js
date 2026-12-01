const test = require('node:test');
const assert = require('node:assert/strict');
const mvHls = require('../mv-hls');

const SAMPLE_MASTER_M3U8 = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=550000,RESOLUTION=640x360,FRAME-RATE=30,CODECS="avc1.4d401e,mp4a.40.2"
https://manifest.googlevideo.com/api/manifest/hls_variant/360p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=1280x720,FRAME-RATE=30,CODECS="avc1.4d401f,mp4a.40.2"
https://manifest.googlevideo.com/api/manifest/hls_variant/720p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=1280x720,FRAME-RATE=30,CODECS="vp09.00.31.08,mp4a.40.2"
https://manifest.googlevideo.com/api/manifest/hls_variant/720p_vp9/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,FRAME-RATE=60,CODECS="avc1.64002a,mp4a.40.2"
https://manifest.googlevideo.com/api/manifest/hls_variant/1080p/index.m3u8
`;

test('mv-hls: parseHlsMasterPlaylist extracts height, width, bandwidth, fps, codecs, codecFamily', () => {
  const variants = mvHls.parseHlsMasterPlaylist(SAMPLE_MASTER_M3U8);
  assert.equal(variants.length, 4);
  assert.equal(variants[0].height, 360);
  assert.equal(variants[0].codecFamily, 'avc1');
  assert.equal(variants[1].height, 720);
  assert.equal(variants[1].codecFamily, 'avc1');
  assert.equal(variants[2].codecFamily, 'vp09');
  assert.equal(variants[3].height, 1080);
  assert.equal(variants[3].fps, 60);
});

test('mv-hls: pickVariant prefers avc1, auto=720p, and downgrades to closest lower height', () => {
  const variants = mvHls.parseHlsMasterPlaylist(SAMPLE_MASTER_M3U8);

  const autoPick = mvHls.pickVariant(variants, 'auto');
  assert.equal(autoPick.variant.height, 720);
  assert.equal(autoPick.variant.codecFamily, 'avc1');
  assert.equal(autoPick.fallback, false);

  const downgradePick = mvHls.pickVariant(variants, '900p');
  assert.equal(downgradePick.variant.height, 720);
  assert.equal(downgradePick.fallback, true);
});

test('mv-hls: computePlayerTtlMs caps at 30m and respects expire - 5m', () => {
  const now = 1_700_000_000_000;
  const expireIn10Min = Math.floor((now + 10 * 60 * 1000) / 1000);
  const ttl10 = mvHls.computePlayerTtlMs(`https://manifest.googlevideo.com/master.m3u8?expire=${expireIn10Min}`, now);
  assert.equal(ttl10, 5 * 60 * 1000);

  const expireIn2Hr = Math.floor((now + 120 * 60 * 1000) / 1000);
  const ttlCap = mvHls.computePlayerTtlMs(`https://manifest.googlevideo.com/master.m3u8?expire=${expireIn2Hr}`, now);
  assert.equal(ttlCap, 30 * 60 * 1000);
});

test('mv-hls: getVisionPlayer caches by videoId and re-fetches when force=true', async () => {
  mvHls.clearPlayerCache();
  const prevFetch = globalThis.__eclipseFetch;
  let playerCalls = 0;
  globalThis.__eclipseFetch = async (url) => {
    if (String(url).includes('youtube.com/youtubei/v1/player')) {
      playerCalls++;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          playabilityStatus: { status: 'OK' },
          streamingData: { hlsManifestUrl: `https://manifest.googlevideo.com/master.m3u8?expire=${Math.floor(Date.now() / 1000) + 3600}` },
        }),
      };
    }
    return { ok: true, status: 200, text: async () => '"VISITOR_DATA":"v123"' };
  };
  try {
    const a = await mvHls.getVisionPlayer('hGu7BVQy5G0');
    const b = await mvHls.getVisionPlayer('hGu7BVQy5G0');
    assert.equal(playerCalls, 1);
    assert.equal(a.hlsManifestUrl, b.hlsManifestUrl);
    await mvHls.getVisionPlayer('hGu7BVQy5G0', { force: true });
    assert.equal(playerCalls, 2);
  } finally {
    globalThis.__eclipseFetch = prevFetch;
    mvHls.clearPlayerCache();
  }
});
