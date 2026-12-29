import './src/utils/quietLog';
// Inter for all text, before anything renders (Calm Surfaces 3)
import './src/utils/defaultFont';
import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
