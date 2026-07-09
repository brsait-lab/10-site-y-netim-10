import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { Button } from "./Button";

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

/**
 * Reusable error state — shown when a data fetch fails.
 * Pairs with EmptyState/SectionHeader to give every screen a consistent
 * Loading / Empty / Error / Success cycle.
 */
export function ErrorState({
  title = "Bir şeyler ters gitti",
  description = "Veriler yüklenirken bir hata oluştu. Lütfen tekrar deneyin.",
  onRetry,
}: ErrorStateProps) {
  const colors = useColors();

  return (
    <View style={styles.container}>
      <View style={[styles.iconWrap, { backgroundColor: colors.destructive + "18" }]}>
        <Feather name="alert-triangle" size={24} color={colors.destructive} />
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.mutedForeground }]}>{description}</Text>
      {onRetry && (
        <Button title="Tekrar dene" onPress={onRetry} variant="outline" size="sm" style={styles.action} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 6 },
  iconWrap: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  title: { fontSize: 15, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  description: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 19 },
  action: { marginTop: 12 },
});
