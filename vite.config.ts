import { defineConfig, type Plugin } from 'vite';

function youtubeSdkPlugin(): Plugin {
  const isYoutube = process.env.VITE_TARGET === 'youtube';
  return {
    name: 'youtube-playables-sdk',
    transformIndexHtml(html) {
      if (!isYoutube) return html;
      return html.replace(
        '<head>',
        '<head>\n    <script src="https://www.youtube.com/game_api/v1"></script>'
      );
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [youtubeSdkPlugin()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 8192,
    minify: 'esbuild',
  },
});
