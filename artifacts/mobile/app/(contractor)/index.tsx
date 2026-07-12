import { getConstructionProgress, type ConstructionProgressDto } from "@workspace/api-client-react";
import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { useColors } from "@/hooks/useColors";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PhaseBadge } from "@/components/ui/PhaseBadge";
import { ProgressCard } from "@/components/ui/ProgressCard";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Timeline, type TimelineItem } from "@/components/ui/Timeline";

type ScreenState = "loading" | "empty" | "error" | "success";

function milestonesToTimeline(progress: ConstructionProgressDto): TimelineItem[] {
  return progress.milestones.map((m: ConstructionProgressDto["milestones"][number]) => ({
    id: m.id,
    title: m.title,
    metaLabel: m.isCompleted ? "Tamamlandı" : "Planlandı",
    dateLabel: m.completedAt
      ? new Date(m.completedAt).toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" })
      : undefined,
    status: m.isCompleted ? "completed" : "upcoming",
    icon: m.isCompleted ? "check" : "clock",
  }));
}

/**
 * Contractor Dashboard (Sprint 2 / Görev 2-A scaffold).
 *
 * Multi-site ready by construction: the screen operates on an explicit
 * `activeSiteId`, never a global implicit "the site". Today the backend
 * (`requireContractorSite`) restricts a contractor to a single site
 * (`User.siteId`), so `sites` only ever has one entry — but the UI already
 * renders a site switcher affordance so a future `ContractorSite` join table
 * (v2, multi-site contractors) can be wired in without touching this screen.
 *
 * The actual "post weekly update" flow is Görev 2-B scope; this screen only
 * reads/display construction progress.
 */
export default function ContractorDashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, sites } = useAuth();
  const { onConstructionUpdateEvent, onConstructionMilestoneEvent } = useSocket();

  const [activeSiteId, setActiveSiteId] = useState<string | null>(user?.siteId ?? null);
  const [progress, setProgress] = useState<ConstructionProgressDto | null>(null);
  const [state, setState] = useState<ScreenState>("loading");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (user?.siteId && !activeSiteId) setActiveSiteId(user.siteId);
  }, [user?.siteId, activeSiteId]);

  const load = useCallback(async () => {
    if (!activeSiteId) {
      setState("empty");
      return;
    }
    setState((prev) => (prev === "success" ? prev : "loading"));
    try {
      const data = await getConstructionProgress();
      setProgress(data);
      setState(data.totalMilestones === 0 && !data.latestUpdate ? "empty" : "success");
    } catch {
      setState("error");
    }
  }, [activeSiteId]);

  useEffect(() => {
    load();
  }, [load]);

  // Real-time refresh — subscriptions are torn down on unmount to avoid
  // leaking listeners when the contractor navigates away.
  useEffect(() => {
    const unsubUpdate = onConstructionUpdateEvent("construction:update_published", () => {
      load();
    });
    const unsubMilestone = onConstructionMilestoneEvent("construction:milestone_updated", () => {
      load();
    });
    return () => {
      unsubUpdate();
      unsubMilestone();
    };
  }, [onConstructionUpdateEvent, onConstructionMilestoneEvent, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const contractorSites = sites.length > 0 ? sites : user?.siteId ? [{ id: user.siteId, name: "Sahamdaki Site" }] : [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 100 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.greeting, { color: colors.mutedForeground }]}>Merhaba,</Text>
          <Text style={[styles.name, { color: colors.foreground }]}>{user?.name ?? "Müteahhit"}</Text>
        </View>
        <PhaseBadge phase="construction" />
      </View>

      {contractorSites.length > 1 && (
        <View style={[styles.siteSwitcher, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <Feather name="map-pin" size={14} color={colors.primary} />
          <Text style={[styles.siteSwitcherLabel, { color: colors.foreground }]}>
            {contractorSites.find((s) => s.id === activeSiteId)?.name ?? contractorSites[0]?.name}
          </Text>
          <Feather name="chevron-down" size={14} color={colors.mutedForeground} />
        </View>
      )}

      {state === "loading" && (
        <View style={styles.loadingBlock}>
          <View style={[styles.skeleton, { backgroundColor: colors.muted, height: 100 }]} />
          <View style={[styles.skeleton, { backgroundColor: colors.muted, height: 200 }]} />
        </View>
      )}

      {state === "error" && <ErrorState onRetry={load} />}

      {state === "empty" && (
        <EmptyState
          icon="tool"
          title="Henüz ilerleme kaydı yok"
          description="Bu site için kilometre taşı veya haftalık güncelleme eklendiğinde burada görünecek."
        />
      )}

      {state === "success" && progress && (
        <View style={styles.sections}>
          <ProgressCard
            title="İnşaat İlerlemesi"
            percent={progress.progressPercent}
            subtitle={`${progress.completedMilestones}/${progress.totalMilestones} kilometre taşı tamamlandı`}
          />

          <View style={styles.section}>
            <SectionHeader title="Kilometre Taşları" subtitle="Zaman tüneli" icon="flag" />
            {progress.milestones.length > 0 ? (
              <View style={styles.timelineWrap}>
                <Timeline items={milestonesToTimeline(progress)} />
              </View>
            ) : (
              <EmptyState icon="flag" title="Henüz kilometre taşı tanımlanmadı" />
            )}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 20 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  greeting: { fontSize: 13, fontFamily: "Inter_400Regular" },
  name: { fontSize: 20, fontFamily: "Inter_700Bold", marginTop: 2 },
  siteSwitcher: {
    flexDirection: "row", alignItems: "center", gap: 8,
    borderWidth: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14,
  },
  siteSwitcherLabel: { flex: 1, fontSize: 13.5, fontFamily: "Inter_600SemiBold" },
  loadingBlock: { gap: 16 },
  skeleton: { borderRadius: 16 },
  sections: { gap: 20 },
  section: { gap: 12 },
  timelineWrap: { paddingTop: 4, paddingLeft: 4 },
});
