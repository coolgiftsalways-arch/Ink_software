import { useRef, useState, type ComponentRef } from "react";
import { Image, PixelRatio, StyleSheet, View } from "react-native";
import { captureRef } from "react-native-view-shot";

import type { Picked } from "./photos";

/* A design with a see-through background would turn black as a JPEG. So it is
   drawn on white paper first, behind the screen. Put `stage` on the page. */
export function useFlatten() {
  const [job, setJob] = useState<{ photo: Picked; done: (photo: Picked) => void; failed: (error: Error) => void }>();
  const paper = useRef<ComponentRef<typeof View>>(null);
  const problem = () => new Error("This design can’t be opened. Save it as a JPG and try again.");

  const flatten = (photo: Picked) =>
    new Promise<Picked>((done, failed) => setJob({ photo, done, failed })).finally(() => setJob(undefined));

  const scale = job ? Math.min(1, 1400 / Math.max(job.photo.width, job.photo.height)) : 1;
  const width = Math.round((job?.photo.width ?? 1) * scale);
  const height = Math.round((job?.photo.height ?? 1) * scale);
  const size = { width: width / PixelRatio.get(), height: height / PixelRatio.get() };

  const stage = job && (
    <View pointerEvents="none" style={styles.behind}>
      <View ref={paper} collapsable={false} style={[size, styles.paper]}>
        <Image
          source={{ uri: job.photo.uri }}
          style={size}
          fadeDuration={0}
          onLoad={() =>
            requestAnimationFrame(() => {
              captureRef(paper, { format: "jpg", quality: 0.95, width, height })
                .then((uri) => job.done({ uri, width, height, isJpeg: true }))
                .catch(() => job.failed(problem()));
            })
          }
          onError={() => job.failed(problem())}
        />
      </View>
    </View>
  );
  return { stage, flatten };
}

const styles = StyleSheet.create({
  behind: { position: "absolute", top: 0, left: 0, zIndex: -1, opacity: 0.01 },
  paper: { backgroundColor: "#fff" },
});
