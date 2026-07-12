import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";

export interface TimelineItem {
  id: string;
  title: string;
  description?: string;
  /** Real calendar date, formatted by the caller (e.g. "12 Tem 2026"). */
  dateLabel?: string;
  /** Free-form secondary label — e.g. "Hafta 6" for construction, or a category tag. */
  metaLabel?: string;
  status?: "completed" | "current" | "upcoming";
  icon?: keyof typeof Feather.glyphMap;
  accent?: string;
}

interface TimelineProps {
  items: TimelineItem[];
  renderExtra?: (item: TimelineItem) => React.ReactNode;
}

/**
 * Generic, reusable vertical timeline component.
 *
 * Not construction-specific — built so it can be reused later for Delivery
 * milestones, Announcement history, and Activity logs (per Sprint 2 rules:
 * "Timeline bileşeni reusable olsun"). Consumers map their domain data into
 * `TimelineItem[]` and optionally render extra content (e.g. a photo grid)
 * via `renderExtra`.
 */
export function Timeline({ items, renderExtra }: TimelineProps) {
  const colors = useColors();

  return (
    <View>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        const dotColor =
          item.accent ??
          (item.status === "completed"
            ? colors.success
            : item.status === "current"
              ? colors.primary
              : colors.mutedForeground);

        return (
          <View key={item.id} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: dotColor }]}>
                {item.icon && <Feather name={item.icon} size={11} color="#fff" />}
              </View>
              {!isLast && <View style={[styles.line, { backgroundColor: colors.border }]} />}
            </View>

            <View style={[styles.content, isLast ? undefined : styles.contentSpacing]}>
              <View style={styles.metaRow}>
                {item.metaLabel && (
                  <Text style={[styles.metaLabel, { color: colors.primary }]}>{item.metaLabel}</Text>
                )}
                {item.dateLabel && (
                  <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>{item.dateLabel}</Text>
                )}
              </View>
              <Text style={[styles.title, { color: colors.foreground }]}>{item.title}</Text>
              {item.description && (
                <Text style={[styles.description, { color: colors.mutedForeground }]}>{item.description}</Text>
              )}
              {renderExtra?.(item)}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  rail: { alignItems: "center", width: 24 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", zIndex: 1 },
  line: { flex: 1, width: 2, marginVertical: 2 },
  content: { flex: 1, paddingLeft: 12 },
  contentSpacing: { paddingBottom: 20 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 3 },
  metaLabel: { fontSize: 11.5, fontFamily: "Inter_600SemiBold" },
  dateLabel: { fontSize: 11.5, fontFamily: "Inter_400Regular" },
  title: { fontSize: 14.5, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  description: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18.5 },
});
