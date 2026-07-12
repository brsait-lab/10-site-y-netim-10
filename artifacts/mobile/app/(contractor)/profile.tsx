import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { Button } from "@/components/ui/Button";
import { SectionHeader } from "@/components/ui/SectionHeader";

export default function ContractorProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}
    >
      <SectionHeader title="Profil" subtitle="Müteahhit hesabı" icon="user" />

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
        <View style={styles.row}>
          <Feather name="user" size={16} color={colors.mutedForeground} />
          <Text style={[styles.value, { color: colors.foreground }]}>{user?.name}</Text>
        </View>
        <View style={styles.row}>
          <Feather name="mail" size={16} color={colors.mutedForeground} />
          <Text style={[styles.value, { color: colors.foreground }]}>{user?.email}</Text>
        </View>
        <View style={styles.row}>
          <Feather name="phone" size={16} color={colors.mutedForeground} />
          <Text style={[styles.value, { color: colors.foreground }]}>{user?.phone || "—"}</Text>
        </View>
      </View>

      <Button title="Çıkış Yap" variant="outline" onPress={logout} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 20 },
  card: { borderWidth: 1, padding: 16, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  value: { fontSize: 14, fontFamily: "Inter_500Medium" },
});
