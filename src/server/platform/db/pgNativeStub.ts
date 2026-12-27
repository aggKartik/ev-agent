/**
 * `pg` optionally loads `pg-native`. The hosted Nitro bundle cannot resolve
 * that optional peer and throws at import time. The app uses the pure JS
 * driver, so this stub keeps the Node server bootable without native bindings.
 */
const pgNativeStub = {};

export default pgNativeStub;
