export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const videoId = url.searchParams.get('v') || '60gOh6eCrkw';
  const t0 = Date.now();

  const clients = [
    {
      name: 'IOS',
      context: {
        client: {
          clientName: 'IOS',
          clientVersion: '20.10.4',
          deviceMake: 'Apple',
          deviceModel: 'iPhone16,2',
          osName: 'iPhone',
          osVersion: '18.3.2.22D82',
          hl: 'en',
          gl: 'ID',
        },
      },
      ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)',
    },
    {
      name: 'ANDROID_VR',
      context: {
        client: {
          clientName: 'ANDROID_VR',
          clientVersion: '1.62.27',
          deviceMake: 'Oculus',
          deviceModel: 'Quest 3',
          osName: 'Android',
          osVersion: '14',
          hl: 'en',
          gl: 'ID',
        },
      },
      ua: 'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 14; en_US; Quest 3; Build/UP1A.231005.007.A1; Cronet/132.0.6808.3)',
    },
  ];

  const results: Record<string, unknown>[] = [];
  for (const c of clients) {
    try {
      const resp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': c.ua,
        },
        body: JSON.stringify({
          videoId,
          context: c.context,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      const data = await resp.json();
      const status = data?.playabilityStatus?.status;
      const reason = data?.playabilityStatus?.reason || '';
      const formats = [
        ...(data?.streamingData?.adaptiveFormats || []),
        ...(data?.streamingData?.formats || []),
      ];
      const withUrl = formats.filter((f: { url?: string }) => Boolean(f.url));
      let testFetchStatus: number | null = null;
      if (withUrl.length > 0) {
        const audio =
          withUrl.find((f: { mimeType?: string }) => (f.mimeType || '').startsWith('audio/mp4')) ||
          withUrl[0];
        const rangeResp = await fetch(audio.url, {
          headers: { Range: 'bytes=0-255', 'User-Agent': c.ua },
        });
        testFetchStatus = rangeResp.status;
      }
      results.push({
        client: c.name,
        ms: Date.now() - t0,
        http: resp.status,
        status,
        reason,
        totalFormats: formats.length,
        directUrls: withUrl.length,
        testFetchStatus,
      });
    } catch (err) {
      results.push({
        client: c.name,
        ms: Date.now() - t0,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return new Response(JSON.stringify({ videoId, results }, null, 2), {
    headers: { 'Content-Type': 'application/json' },
  });
}
