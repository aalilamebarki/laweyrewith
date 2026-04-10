import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { useQuery } from '@tanstack/react-query';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, LineChart, Line, Legend,
} from 'recharts';
import {
  BarChart3, PieChartIcon, TrendingUp, DollarSign,
  Landmark, Briefcase, ShieldCheck, Gavel,
} from 'lucide-react';
import { getAuthToken } from '@/lib/authClient';

const Analytics = () => {
  const { user } = useAuth();
  const { t } = useLanguage();

  const TYPE_COLORS: Record<string, { color: string; labelKey: string; icon: typeof Landmark }> = {
    civil: { color: '#3b82f6', labelKey: 'analytics.civil', icon: Landmark },
    commercial: { color: '#f59e0b', labelKey: 'analytics.commercial', icon: Briefcase },
    administrative: { color: '#10b981', labelKey: 'analytics.administrative', icon: ShieldCheck },
    other: { color: '#94a3b8', labelKey: 'analytics.other', icon: Gavel },
  };

  const PIE_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#94a3b8'];

  const { data, isLoading } = useQuery({
    queryKey: ['court_analytics', user?.id],
    queryFn: async () => {
      const session = { data: { session: { access_token: getAuthToken() } } };
      const token = session.data.session?.access_token;
      if (!token) return null;
      const res = await fetch('/api/courts/analytics', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });

  const pieData = data?.byType
    ? Object.entries(data.byType)
        .filter(([, v]) => (v as number) > 0)
        .map(([key, value]) => ({
          name: t(TYPE_COLORS[key]?.labelKey || 'analytics.other'),
          value: value as number,
          color: TYPE_COLORS[key]?.color || '#94a3b8',
        }))
    : [];

  const barData = data?.topCourts || [];
  const trendData = data?.monthlyTrend || [];

  const financialData = data?.financialByType
    ? Object.entries(data.financialByType).map(([key, val]: [string, any]) => ({
        type: t(TYPE_COLORS[key]?.labelKey || 'analytics.other'),
        revenue: Math.round(val.revenue),
        tax: Math.round(val.tax),
        total: Math.round(val.total),
        count: val.count,
        color: TYPE_COLORS[key]?.color || '#94a3b8',
      }))
    : [];

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('analytics.title')}</h1>
          <p className="text-muted-foreground">{t('analytics.subtitle')}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}
        </div>
      </div>
    );
  }

  const hasData = data && data.totalCases > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('analytics.title')}</h1>
          <p className="text-muted-foreground">{t('analytics.subtitle')}</p>
        </div>
        {hasData && (
          <div className="flex items-center gap-3">
            {Object.entries(TYPE_COLORS).filter(([k]) => k !== 'other').map(([key, config]) => (
              <div key={key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: config.color }} />
                {t(config.labelKey)}
              </div>
            ))}
          </div>
        )}
      </div>

      {!hasData ? (
        <Card>
          <CardContent className="py-16 text-center">
            <BarChart3 className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">{t('analytics.emptyState')}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl border border-border bg-card text-center">
              <p className="text-2xl font-black text-foreground">{data.totalCases}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{t('analytics.totalCases')}</p>
            </div>
            <div className="p-4 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-center">
              <p className="text-2xl font-black text-blue-600">{data.byType?.civil || 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{t('analytics.civilCases')}</p>
            </div>
            <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-center">
              <p className="text-2xl font-black text-amber-600">{data.byType?.commercial || 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{t('analytics.commercialCases')}</p>
            </div>
            <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-center">
              <p className="text-2xl font-black text-emerald-600">{data.byType?.administrative || 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{t('analytics.adminCases')}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <PieChartIcon className="h-4 w-4 text-primary" />
                  {t('analytics.caseDistribution')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {pieData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        dataKey="value"
                        paddingAngle={3}
                      >
                        {pieData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => [`${value} ${t('analytics.cases')}`, '']}
                        contentStyle={{ borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Legend
                        formatter={(value) => <span className="text-xs">{value}</span>}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">{t('analytics.noData')}</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  {t('analytics.topCourts')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {barData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={barData} layout="vertical" margin={{ right: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis
                        dataKey="court"
                        type="category"
                        width={160}
                        tick={{ fontSize: 10, textAnchor: 'end' }}
                        orientation="left"
                      />
                      <Tooltip
                        formatter={(value: number) => [`${value} ${t('analytics.cases')}`, t('analytics.count')]}
                        contentStyle={{ borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 4, 4]}>
                        {barData.map((entry: any, i: number) => (
                          <Cell key={i} fill={TYPE_COLORS[entry.type]?.color || '#94a3b8'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">{t('analytics.noData')}</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  {t('analytics.monthlyTrend')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {trendData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <LineChart data={trendData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{ borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Legend formatter={(value) => <span className="text-xs">{t(TYPE_COLORS[value]?.labelKey || 'analytics.other')}</span>} />
                      <Line type="monotone" dataKey="civil" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="commercial" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="administrative" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">{t('analytics.noMonthlyData')}</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-primary" />
                  {t('analytics.financialPerf')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {financialData.length > 0 ? (
                  <div className="rounded-xl border border-border overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/50 border-b border-border">
                          <th className="text-start p-2.5 font-semibold">{t('analytics.type')}</th>
                          <th className="text-center p-2.5 font-semibold">{t('analytics.invoices')}</th>
                          <th className="text-center p-2.5 font-semibold">{t('analytics.amountHT')}</th>
                          <th className="text-center p-2.5 font-semibold">{t('analytics.tax')}</th>
                          <th className="text-center p-2.5 font-semibold">{t('analytics.totalTTC')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {financialData.map((row, i) => (
                          <tr key={i} className="border-b border-border/50 hover:bg-accent/30">
                            <td className="p-2.5">
                              <div className="flex items-center gap-2">
                                <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                                <span className="font-medium">{row.type}</span>
                              </div>
                            </td>
                            <td className="p-2.5 text-center font-mono">{row.count}</td>
                            <td className="p-2.5 text-center font-mono" dir="ltr">{row.revenue.toLocaleString()} MAD</td>
                            <td className="p-2.5 text-center font-mono" dir="ltr">{row.tax.toLocaleString()} MAD</td>
                            <td className="p-2.5 text-center font-mono font-semibold" dir="ltr">{row.total.toLocaleString()} MAD</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">{t('analytics.noFinancialData')}</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default Analytics;
