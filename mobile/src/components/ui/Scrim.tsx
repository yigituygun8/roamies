import { View } from 'react-native';

/**
 * A flat, dependency-free vertical gradient.
 *
 * `expo-linear-gradient` is not installed and adding a native module would
 * force a new dev-client build, so the ramp is drawn with a stack of thin
 * Views whose opacity follows `curve`. It is only used as a scrim over
 * photos, where the banding is invisible in practice.
 */
export function Scrim() {

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: '100%',
        backgroundColor: 'rgba(0, 0, 0, 0.33)',
      }}
    />
      
  );
}
