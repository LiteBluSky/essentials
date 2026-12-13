// Native modules installed only as expo-router's optional peers (its drawer
// layout). The app doesn't use them, so they aren't linked: less to build,
// and their deep C++ paths break the Windows build (260 character limit).
const unused = {
  platforms: { android: null, ios: null },
}

module.exports = {
  dependencies: {
    'react-native-gesture-handler': unused,
    'react-native-reanimated': unused,
    'react-native-worklets': unused,
  },
}
