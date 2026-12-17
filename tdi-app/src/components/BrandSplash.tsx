import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

export function BrandSplash() {
  const reveal = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.sequence([
        Animated.delay(120),
        Animated.timing(reveal, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      ]),
      Animated.loop(Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.35, duration: 950, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ]))
    ]).start();
  }, [glow, reveal]);

  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.mark, { opacity: reveal, transform: [{ scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] }) }] }]}>
        <Animated.View style={[styles.goldRing, { opacity: glow }]} />
        <Text style={styles.monogram}>DM</Text>
      </Animated.View>
      <Animated.View style={{ opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
        <Text style={styles.name}>DIGNIFIED MEDIA</Text>
        <Text style={styles.tagline}>EVERY MOMENT, BEAUTIFULLY PRESERVED</Text>
      </Animated.View>
      <View style={styles.bottom}><View style={styles.line} /><Text style={styles.loading}>PREPARING YOUR EXPERIENCE</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#111D32", alignItems: "center", justifyContent: "center", padding: 28 },
  mark: { width: 116, height: 116, borderRadius: 58, borderWidth: 1, borderColor: "#B99457", alignItems: "center", justifyContent: "center", marginBottom: 28 },
  goldRing: { position: "absolute", width: 104, height: 104, borderRadius: 52, borderWidth: 2, borderColor: "#E0C28C" },
  monogram: { color: "#E3C58F", fontSize: 34, fontWeight: "300", letterSpacing: 2 },
  name: { color: "#FFF", fontSize: 19, fontWeight: "800", letterSpacing: 3, textAlign: "center" },
  tagline: { color: "#D3B77F", fontSize: 9, letterSpacing: 1.7, textAlign: "center", marginTop: 12 },
  bottom: { position: "absolute", bottom: 54, alignItems: "center" },
  line: { width: 34, height: 2, backgroundColor: "#C5A36A", marginBottom: 13 },
  loading: { color: "#AEB8C8", fontSize: 9, letterSpacing: 1.8 }
});
