const { InjectManifest } = require('workbox-webpack-plugin');

module.exports = {
  // ... other config
  plugins: [
    new InjectManifest({
      swSrc: './src/sw.js',
      swDest: 'service-worker.js',
      exclude: [/\.map$/, /manifest\.json$/]
    })
  ]
};