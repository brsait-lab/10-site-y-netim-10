import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";

export type SitePhase = "sales" | "construction" | "delivery" | "living";

const PHASE_META: Record<SitePhase, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  sales: { label: "Satış", icon: "tag" },
  construction: { label: "İnşaat", icon: "tool" },
  delivery: { label: "Teslim", icon: "key" },
  living: { label: "Yaşam", icon: "home" },
};

interface PhaseBadgeProps {
  phase: SitePhase;
  size?: "sm" | "md";
}

/**
 * Reusable badge showing a site's lifecycle phase
 * (sales → construction → delivery → living).
 */
export function PhaseBadge({ phase, size = "md" }: PhaseBadgeProps) {
  const colors = useColors();
  const meta = PHASE_META[phase];
  const fontSize = size === "sm" ? 11 : 12.5;
  const iconSize = size === "sm" ? 11 : 13;
  const paddingV = size === "sm" ? 4 : 6;
  const paddingH = size === "sm" ? 8 : 10;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: colors.primaryLight,
          borderRadius: 999,
          paddingVertical: paddingV,
          paddingHorizontal: paddingH,
        },
      ]}
    >
      <Feather name={meta.icon} size={iconSize} color={colors.primary} />
      <Text style={[styles.label, { color: colors.primary, fontSize }]}>{meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start" },
  label: { fontFamily: "Inter_600SemiBold" },
});
