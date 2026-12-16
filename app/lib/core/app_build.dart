// Which build of the app this is. A build sets it with --dart-define=APP_BUILD=<whole number>; it goes up with every release.
// The server names the oldest build it still serves (/auth/me, minAppBuild); an older app asks the person to update.
const appBuild = int.fromEnvironment('APP_BUILD', defaultValue: 1);
