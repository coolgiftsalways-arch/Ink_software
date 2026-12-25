import { useImperativeHandle, type Ref } from "react";
import { StyleSheet, View, type ImageSourcePropType } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useRotationGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

const MIN = 0.25;
const MAX = 4;
const limit = (value: number) => {
  "worklet";
  return Math.min(MAX, Math.max(MIN, value));
};

export interface MovableActions {
  resize: (by: number) => void;
  turn: (degrees: number) => void;
  reset: () => void;
}

/*
  The photo with a tattoo on it. One finger moves the design, two fingers make
  it bigger and turn it. The fingers can be anywhere on the photo, so they
  don't cover the design. This runs outside React, so it stays smooth.
*/
export function Movable({
  photo,
  design,
  width,
  height,
  actions,
}: {
  photo: ImageSourcePropType;
  design: ImageSourcePropType;
  width: number;
  height: number;
  actions: Ref<MovableActions>;
}) {
  const x = useSharedValue(0); // From the middle of the photo
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const angle = useSharedValue(0);

  const pan = usePanGesture({
    minDistance: 2,
    onUpdate: (event) => {
      "worklet";
      x.value = Math.min(width / 2, Math.max(-width / 2, x.value + event.changeX));
      y.value = Math.min(height / 2, Math.max(-height / 2, y.value + event.changeY));
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (event) => {
      "worklet";
      scale.value = limit(scale.value * event.scaleChange);
    },
  });
  const rotation = useRotationGesture({
    onUpdate: (event) => {
      "worklet";
      angle.value += event.rotationChange;
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, rotation);

  // Buttons do the same, for people who can't use two fingers.
  useImperativeHandle(actions, () => ({
    resize: (by) => {
      scale.value = withSpring(limit(scale.value * by));
    },
    turn: (degrees) => {
      angle.value = withSpring(angle.value + (degrees * Math.PI) / 180);
    },
    reset: () => {
      x.value = withSpring(0);
      y.value = withSpring(0);
      scale.value = withSpring(1);
      angle.value = withSpring(0);
    },
  }));

  const size = Math.min(width, height) * 0.42;
  const place = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${angle.value}rad` }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityLabel="Your photo with the tattoo. Use the buttons below to change its size and turn it."
        style={[styles.photo, { width, height }]}
      >
        <Animated.Image source={photo} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <Animated.Image
          testID="tattoo"
          source={design}
          resizeMode="contain"
          style={[styles.design, { width: size, height: size, left: (width - size) / 2, top: (height - size) / 2 }, place]}
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  photo: { overflow: "hidden", borderRadius: 16, isolation: "isolate" },
  // White paper disappears and the skin shows through the ink.
  design: { position: "absolute", opacity: 0.86, mixBlendMode: "multiply" },
});
