import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, LineChart, Line, Legend,
} from 'recharts';
import {
  BarChart3, PieChartIcon, TrendingUp, DollarSign,
  Landmark, Briefcase, ShieldCheck, Gavel,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getAuthToken } from '@/lib/authClient';

const TYPE_COLORS: Record<string, { color: string; label: string; icon: typeof Landmark }> = {
  civil: { color: '#3b82f6', label: 'مدني / جنائي', icon: Landmark },
  commercial: { color: '#f59e0b', label: 'تجاري', icon: Briefcase },
  administrative: { color: '#10b981', label: 'إداري', icon: ShieldCheck },
  other: { color: '#94a3b8', label: 'أخرى', icon: Gavel },
};

const PIE_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#94a3b8'];

const Analytics = () => {
  const { user } = useAuth();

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
          name: TYPE_COLORS[key]?.label || key,
          value: value as number,
          color: TYPE_COLORS[key]?.color || '#94a3b8',
        }))
    : [];

  const barData = data?.topCourts || [];
  const trendData = data?.monthlyTrend || [];

  const financialData = data?.financialByType
    ? Object.entries(data.financialByType).map(([key, val]: [string, any]) => ({
        type: TYPE_COLORS[key]?.label || key,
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
          <h1 className="text-2xl font-bold text-foreground">الإحصائيات</h1>
          <p className="text-muted-foreground">إحصائيات وتحليلات المكتب</p>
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
          <h1 className="text-2xl font-bold text-foreground">الإحصائيات</h1>
          <p className="text-muted-foreground">إحصائيات وتحليلات المكتب حسب نوع المحكمة</p>
        </div>
        {hasData && (
          <div className="flex items-center gap-3">
            {Object.entries(TYPE_COLORS).filter(([k]) => k !== 'other').map(([key, config]) => (
              <div key={key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: config.color }} />
                {config.label}
              </div>
            ))}
          </div>
        )}
      </div>

      {!hasData ? (
        <Card>
          <CardContent className="py-16 text-center">
            <BarChart3 className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">أضف ملفات قضائية لتظهر الإحصائيات</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Stats Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl border border-border bg-card text-center">
              <p className="text-2xl font-black text-foreground">{data.totalCases}</p>
              <p className="text-[11px] text-muted-foreground mt-1">إجمالي الملفات</p>
            </div>
            <div className="p-4 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-center">
              <p className="text-2xl font-black text-blue-600">{data.byType?.civil || 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">ملفات مدنية</p>
            </div>
            <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-center">
              <p className="text-2xl font-black text-amber-600">{data.byType?.commercial || 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">ملفات تجارية</p>
            </div>
            <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-center">
              <p className="text-2xl font-black text-emerald-600">{data.byType?.administrative || 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">ملفات إدارية</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Pie Chart */}
            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <PieChartIcon className="h-4 w-4 text-primary" />
                  توزيع الملفات حسب الاختصاص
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
                        formatter={(value: number) => [`${value} ملف`, '']}
                        contentStyle={{ direction: 'rtl', borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Legend
                        formatter={(value) => <span className="text-xs">{value}</span>}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">لا توجد بيانات</p>
                )}
              </CardContent>
            </Card>

            {/* Bar Chart - Top Courts */}
            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  أعلى 10 محاكم بعدد الملفات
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
                        tick={{ fontSize: 10, textAnchor: 'start' }}
                        orientation="right"
                      />
                      <Tooltip
                        formatter={(value: number) => [`${value} ملف`, 'العدد']}
                        contentStyle={{ direction: 'rtl', borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 4, 4]}>
                        {barData.map((entry: any, i: number) => (
                          <Cell key={i} fill={TYPE_COLORS[entry.type]?.color || '#94a3b8'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">لا توجد بيانات</p>
                )}
              </CardContent>
            </Card>

            {/* Timeline Chart */}
            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  تطور الملفات الشهري حسب الاختصاص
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
                        contentStyle={{ direction: 'rtl', borderRadius: '12px', fontSize: '12px' }}
                      />
                      <Legend formatter={(value) => <span className="text-xs">{TYPE_COLORS[value]?.label || value}</span>} />
                      <Line type="monotone" dataKey="civil" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="commercial" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="administrative" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">لا توجد بيانات شهرية</p>
                )}
              </CardContent>
            </Card>

            {/* Financial Table */}
            <Card className="border-border/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-primary" />
                  الأداء المالي حسب نوع المحكمة
                </CardTitle>
              </CardHeader>
              <CardContent>
                {financialData.length > 0 ? (
                  <div className="rounded-xl border border-border overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/50 border-b border-border">
                          <th className="text-right p-2.5 font-semibold">النوع</th>
                          <th className="text-center p-2.5 font-semibold">الفواتير</th>
                          <th className="text-center p-2.5 font-semibold">ق.ض (HT)</th>
                          <th className="text-center p-2.5 font-semibold">TVA</th>
                          <th className="text-center p-2.5 font-semibold">الإجمالي (TTC)</th>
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
                            <td className="p-2.5 text-center font-mono">{row.revenue.toLocaleString()} د.م</td>
                            <td className="p-2.5 text-center font-mono">{row.tax.toLocaleString()} د.م</td>
                            <td className="p-2.5 text-center font-mono font-semibold">{row.total.toLocaleString()} د.م</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground py-12 text-sm">لا توجد بيانات مالية</p>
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
