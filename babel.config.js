module.exports = function (api) {
  api.cache(true);

  return {
    presets: ['babel-preset-expo'],
    plugins: ['./scripts/babel-disable-font-scaling.js', 'react-native-reanimated/plugin'],
  };
};
