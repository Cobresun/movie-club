import { http, HttpResponse } from "msw";

import { type Gif, type GiphyGif } from "@/service/useGiphy";

const toGiphy = ({ id, title, width, height }: Gif): GiphyGif => ({
  id,
  title,
  images: { fixed_width: { width: String(width), height: String(height) } },
});

/**
 * GIPHY's trending and search endpoints over a fixed set of GIFs. A search
 * matches on title, as a stand-in for GIPHY's own ranking.
 */
export const giphyApi = (gifs: Gif[]) => [
  http.get("https://api.giphy.com/v1/gifs/trending", () =>
    HttpResponse.json<{ data: GiphyGif[] }>({ data: gifs.map(toGiphy) }),
  ),
  http.get("https://api.giphy.com/v1/gifs/search", ({ request }) => {
    const query = new URL(request.url).searchParams.get("q")?.toLowerCase() ?? "";
    return HttpResponse.json<{ data: GiphyGif[] }>({
      data: gifs.filter((gif) => gif.title.toLowerCase().includes(query)).map(toGiphy),
    });
  }),
];
