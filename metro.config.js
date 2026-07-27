const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push('bundle', 'md', 'tif', 'tiff', 'glb', 'hdr');

module.exports = config;
