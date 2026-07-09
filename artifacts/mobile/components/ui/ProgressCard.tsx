import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

interface ProgressCardProps {
  title: string;
  percent: number;
  subtitle?: string;
  accent?: string;
}

/**
 * Reusable progress summary card — used for construction progress,
 * milestone completion ratio, delivery completion ratio, etc.
 * Purely presentational: caller decides what "percent" represents.
 */
export function ProgressCard({ title, percent, subtitle, accent }: ProgressCardProps) {
  const colors = useColors();
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const barColor = accent ?? colors.primary;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.percent, { color: barColor }]}>%{clamped}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.muted }]}>
        <View style={[styles.fill, { width: `${clamped}%`, backgroundColor: barColor }]} />
      </View>
      {subtitle && <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 10 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  percent: { fontSize: 15, fontFamily: "Inter_700Bold" },
  track: { height: 8, borderRadius: 999, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999 },
  subtitle: { fontSize: 12.5, fontFamily: "Inter_400Regular" },
});
