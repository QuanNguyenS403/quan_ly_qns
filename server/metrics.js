import { getTodayVN, getDateDaysAgoVN, nowVNISO } from './time.js';

export function isCancelledOrder(o) {
  return String(o?.order_status || '').toUpperCase() === 'CANCELLED';
}

export function isCodOrder(o) {
  return /cod|nhận hàng/i.test(String(o?.payment_method || ''));
}

export function isPaidOrder(o) {
  return String(o?.payment_status || '').toUpperCase() === 'PAID';
}

export function isVerifyTransferOrder(o) {
  if (isCancelledOrder(o) || isCodOrder(o)) return false;
  const ps = String(o?.payment_status || '').toUpperCase();
  return ps === 'AWAITING_PAYMENT' || ps === 'UNPAID';
}

export function isCodUnsettledOrder(o) {
  if (isCancelledOrder(o) || !isCodOrder(o)) return false;
  return !isPaidOrder(o);
}

export function isMissingTrackingOrder(o) {
  if (isCancelledOrder(o)) return false;
  return !String(o?.tracking_code || '').trim();
}

export function classifySkuState(variant, threshold = 5) {
  if (!variant || variant.stock_verified === 0 || variant.stock === null || variant.stock === undefined) {
    return 'unknown';
  }
  const available = (Number(variant.stock) || 0) - (Number(variant.reserved_stock) || 0);
  if (available < 0) return 'negative';
  if (available === 0) return 'out';
  if (available < threshold) return 'low';
  return 'ok';
}

export function classifyProductStockState(product, variants = [], threshold = 5) {
  const hasVariants = variants.length > 0;
  if (
    product?.stock_verified === 0 ||
    (!hasVariants && (Number(product?.price) || 0) <= 0 && (Number(product?.total_stock) || 0) <= 0)
  ) {
    return 'unknown';
  }
  const totalStock = Number(product?.total_stock) || 0;
  if (totalStock < 0 || variants.some((v) => (Number(v.stock) || 0) - (Number(v.reserved_stock) || 0) < 0)) {
    return 'negative';
  }
  if (totalStock === 0 || (hasVariants && variants.every((v) => (Number(v.stock) || 0) - (Number(v.reserved_stock) || 0) === 0))) {
    return 'out';
  }
  if (
    totalStock < threshold ||
    variants.some((v) => {
      const avail = (Number(v.stock) || 0) - (Number(v.reserved_stock) || 0);
      return avail >= 0 && avail < threshold;
    })
  ) {
    return 'low';
  }
  return 'ok';
}

export function resolvePeriodRange(period = 'all', customFrom = '', customTo = '', now = new Date()) {
  let from = String(customFrom || '').trim();
  let to = String(customTo || '').trim();
  const today = getTodayVN(now);

  if (period === 'today') {
    from = today;
    to = today;
  } else if (period === '7d') {
    from = getDateDaysAgoVN(6, now);
    to = today;
  } else if (period === '30d') {
    from = getDateDaysAgoVN(29, now);
    to = today;
  } else if (period === 'all') {
    from = '';
    to = '';
  }
  return { period, from, to, today };
}

export function computeDashboardSummary(db, { period = 'all', from: rawFrom = '', to: rawTo = '', now = new Date() } = {}) {
  const { from, to, today } = resolvePeriodRange(period, rawFrom, rawTo, now);
  const asOf = nowVNISO(now);
  const snapshotId = `snap-${now.getTime().toString(36)}`;

  const allOrders = db.prepare('SELECT * FROM orders ORDER BY order_date DESC, order_time DESC').all();
  const periodOrders = allOrders.filter((o) => {
    const d = o.order_date || '';
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });

  // 1. Open Queues (ALWAYS scope=open across ALL dates, excluding CANCELLED)
  const verifyTransferOrders = allOrders.filter(isVerifyTransferOrder);
  const codUnsettledOrders = allOrders.filter(isCodUnsettledOrder);
  const missingTrackingOrders = allOrders.filter(isMissingTrackingOrder);

  const openOrderSet = new Set([
    ...verifyTransferOrders.map((o) => o.order_code),
    ...codUnsettledOrders.map((o) => o.order_code),
    ...missingTrackingOrders.map((o) => o.order_code),
  ]);
  const rawQueueSum = verifyTransferOrders.length + codUnsettledOrders.length + missingTrackingOrders.length;

  const oldestDateOf = (list) => {
    const dates = list.map((o) => o.order_date).filter(Boolean).sort();
    return dates[0] || null;
  };
  const sumAmount = (list) => list.reduce((s, o) => s + (Number(o.total_amount) || 0), 0);

  // 2. Inventory & SKU state (point-in-time)
  const threshold = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'low_stock_threshold'").get()?.value || 5);
  const products = db.prepare('SELECT * FROM products').all();
  const allVariants = db.prepare('SELECT * FROM product_variants').all();
  const costRows = db.prepare('SELECT product_id, size, AVG(unit_cost) AS unit_cost FROM product_costs WHERE product_id IS NOT NULL GROUP BY product_id, size').all();
  const costMap = new Map();
  const prodAvgCostMap = new Map();
  for (const c of costRows) {
    costMap.set(`${c.product_id}:${String(c.size || '').toUpperCase()}`, Number(c.unit_cost) || 0);
    if (!prodAvgCostMap.has(c.product_id)) prodAvgCostMap.set(c.product_id, []);
    prodAvgCostMap.get(c.product_id).push(Number(c.unit_cost) || 0);
  }
  const prodCostPriceMap = new Map();
  const prodNameLookup = [];
  const normProd = (s = '') =>
    String(s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .trim();
  for (const p of products) {
    if (Number(p.cost_price) > 0) prodCostPriceMap.set(p.id, Number(p.cost_price));
    prodNameLookup.push({ id: p.id, slug: normProd(p.slug || p.id), name: normProd(p.name) });
  }
  const resolveItemProductId = (item) => {
    if (item.product_id) return item.product_id;
    const raw = normProd(item.product_name);
    if (!raw) return null;
    const exact = prodNameLookup.find((p) => p.name === raw || p.slug === raw);
    if (exact) return exact.id;
    const fuzzy = prodNameLookup.find((p) => (p.name && raw.includes(p.name)) || (p.name && p.name.includes(raw)));
    return fuzzy ? fuzzy.id : null;
  };
  const getProdUnitCost = (productId, size = '') => {
    if (size && costMap.has(`${productId}:${String(size).toUpperCase()}`)) {
      return costMap.get(`${productId}:${String(size).toUpperCase()}`);
    }
    const arr = prodAvgCostMap.get(productId);
    if (arr && arr.length > 0) {
      return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    }
    return prodCostPriceMap.get(productId) || 0;
  };

  const variantsByProd = new Map();
  for (const v of allVariants) {
    if (!variantsByProd.has(v.product_id)) variantsByProd.set(v.product_id, []);
    variantsByProd.get(v.product_id).push(v);
  }

  let lowStockSkuCount = 0;
  let outStockSkuCount = 0;
  let negativeStockSkuCount = 0;
  let unknownStockProductCount = 0;
  let missingCostSkuCount = 0;
  let costInventoryValue = 0;
  const warningModelIds = new Set();

  for (const p of products) {
    const vars = variantsByProd.get(p.id) || [];
    const pState = classifyProductStockState(p, vars, threshold);
    if (pState === 'unknown') {
      unknownStockProductCount += 1;
    }
    if (vars.length > 0) {
      for (const v of vars) {
        const sState = classifySkuState(v, threshold);
        if (sState === 'low') { lowStockSkuCount += 1; warningModelIds.add(p.id); }
        else if (sState === 'out') { outStockSkuCount += 1; warningModelIds.add(p.id); }
        else if (sState === 'negative') { negativeStockSkuCount += 1; warningModelIds.add(p.id); }

        const avail = Math.max(0, (Number(v.stock) || 0) - (Number(v.reserved_stock) || 0));
        const uc = getProdUnitCost(p.id, v.size);
        if (uc > 0) costInventoryValue += avail * uc;
        else missingCostSkuCount += 1;
      }
    } else {
      const uc = getProdUnitCost(p.id);
      if (uc > 0 && (Number(p.total_stock) || 0) > 0) {
        costInventoryValue += (Number(p.total_stock) || 0) * uc;
      } else if (pState !== 'unknown') {
        missingCostSkuCount += 1;
      }
    }
  }

  // 3. Overdue Tasks (isolated error handling — never fake 0 on failure)
  let overdueTasksCount = null;
  let tasksPending = null;
  let tasksStatus = 'ready';
  let tasksError = '';
  try {
    tasksPending = db.prepare("SELECT COUNT(*) AS cnt FROM tasks WHERE status IN ('todo', 'in_progress')").get().cnt;
    overdueTasksCount = db
      .prepare("SELECT COUNT(*) AS cnt FROM tasks WHERE status != 'done' AND due_date IS NOT NULL AND due_date < ?")
      .get(today).cnt;
  } catch (err) {
    tasksStatus = 'error';
    tasksError = err.message || 'Không tải được công việc';
  }

  const customersCount = db.prepare('SELECT COUNT(*) AS cnt FROM customers').get().cnt;
  const notesTotal = db.prepare('SELECT COUNT(*) AS cnt FROM notes').get().cnt;
  const sources = db.prepare('SELECT name, last_synced_at, last_status, last_message, row_count FROM sheet_sources ORDER BY id ASC').all();
  const syncErrors = sources.filter((s) => s.last_status !== 'success');

  // 4. Period-bound Report Calculations
  let paidRevenue = 0;
  let expectedRevenue = 0;
  let bookedRevenue = 0;
  let confirmedRevenue = 0;
  let refundedTotal = 0;
  let cancelledCount = 0;
  const statusMap = {};
  const dateMap = {};
  const provinceMap = {};

  for (const o of periodOrders) {
    const amt = Number(o.total_amount) || 0;
    const refunded = Number(o.refunded_amount) || 0;
    const st = o.order_status || 'UNKNOWN';
    statusMap[st] = (statusMap[st] || 0) + 1;

    if (st === 'CANCELLED') {
      cancelledCount += 1;
      refundedTotal += refunded;
    } else {
      bookedRevenue += amt;
      refundedTotal += refunded;
      if (isPaidOrder(o)) {
        paidRevenue += Math.max(0, amt - refunded);
      } else {
        expectedRevenue += amt;
      }
      if (st === 'CONFIRMED' || st === 'COMPLETED' || st === 'DELIVERED') {
        confirmedRevenue += amt;
      }
    }

    const d = o.order_date || 'N/A';
    if (!dateMap[d]) dateMap[d] = { date: d, revenue: 0, booked: 0, expected: 0, orders: 0 };
    if (st !== 'CANCELLED') {
      dateMap[d].booked += amt;
      if (isPaidOrder(o)) dateMap[d].revenue += Math.max(0, amt - refunded);
      else dateMap[d].expected += amt;
    }
    dateMap[d].orders += 1;

    const prov = o.province || 'Khác';
    provinceMap[prov] = (provinceMap[prov] || 0) + 1;
  }

  // Gross profit & Top products strictly scoped to periodOrders (fixes F02!)
  const periodOrderCodes = periodOrders.filter((o) => !isCancelledOrder(o)).map((o) => o.order_code);
  let grossProfit = 0;
  let matchedCostQty = 0;
  let totalSoldQty = 0;
  const topProdMap = new Map();

  if (periodOrderCodes.length > 0) {
    const placeholders = periodOrderCodes.map(() => '?').join(',');
    const itemRows = db
      .prepare(
        `SELECT oi.product_id, oi.product_name, oi.color, oi.size, oi.quantity, oi.line_total
         FROM order_items oi
         WHERE oi.order_code IN (${placeholders})`
      )
      .all(...periodOrderCodes);

    for (const it of itemRows) {
      const qty = Number(it.quantity) || 0;
      const lineTotal = Number(it.line_total) || 0;
      totalSoldQty += qty;

      const resolvedProductId = resolveItemProductId(it);
      const sizeMatch = String(it.size || '').trim().toUpperCase().match(/\b(XS|S|M|L|XL|XXL)\b/);
      const unitCost = resolvedProductId ? getProdUnitCost(resolvedProductId, sizeMatch ? sizeMatch[1] : '') : 0;
      if (unitCost > 0) {
        grossProfit += lineTotal - unitCost * qty;
        matchedCostQty += qty;
      }

      const key = it.product_name || 'Khác';
      if (!topProdMap.has(key)) topProdMap.set(key, { product_name: key, total_qty: 0, total_sales: 0 });
      const agg = topProdMap.get(key);
      agg.total_qty += qty;
      agg.total_sales += lineTotal;
    }
  }

  const topProducts = [...topProdMap.values()].sort((a, b) => b.total_sales - a.total_sales).slice(0, 6);

  const totalStock = products.reduce((sum, p) => sum + (Number(p.total_stock) || 0), 0);
  const retailInventoryValue = products.reduce((sum, p) => sum + (Number(p.total_stock) || 0) * (Number(p.price) || 0), 0);
  const activeOrdersCount = periodOrders.length - cancelledCount;
  const avgOrderValue = activeOrdersCount > 0 ? Math.round(bookedRevenue / activeOrdersCount) : null;

  const openQueues = {
    verify_transfer: {
      metric: 'verify_transfer',
      scope: 'open',
      dateField: null,
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'ready',
      unit: 'order',
      count: verifyTransferOrders.length,
      amount: sumAmount(verifyTransferOrders),
      oldestDate: oldestDateOf(verifyTransferOrders),
      asOf,
      snapshotId,
      detailPath: '/don-hang?queue=verify_transfer&scope=open',
    },
    cod_unsettled: {
      metric: 'cod_unsettled',
      scope: 'open',
      dateField: null,
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'ready',
      unit: 'order',
      count: codUnsettledOrders.length,
      amount: sumAmount(codUnsettledOrders),
      oldestDate: oldestDateOf(codUnsettledOrders),
      asOf,
      snapshotId,
      detailPath: '/don-hang?queue=cod_unsettled&scope=open',
    },
    missing_tracking: {
      metric: 'missing_tracking',
      scope: 'open',
      dateField: null,
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'ready',
      unit: 'order',
      count: missingTrackingOrders.length,
      oldestDate: oldestDateOf(missingTrackingOrders),
      asOf,
      snapshotId,
      detailPath: '/don-hang?queue=missing_tracking&scope=open',
    },
    stock_unknown: {
      metric: 'stock_unknown',
      scope: 'open',
      dateField: null,
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'ready',
      unit: 'product',
      count: unknownStockProductCount,
      asOf,
      snapshotId,
      detailPath: '/san-pham?view=inventory&stockState=unknown',
    },
    low_stock_sku: {
      metric: 'low_stock_sku',
      scope: 'open',
      dateField: null,
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'ready',
      unit: 'sku',
      count: lowStockSkuCount + outStockSkuCount + negativeStockSkuCount,
      lowCount: lowStockSkuCount,
      outCount: outStockSkuCount,
      negativeCount: negativeStockSkuCount,
      modelCount: warningModelIds.size,
      asOf,
      snapshotId,
      detailPath: '/san-pham?view=inventory&stockState=low',
    },
    overdue_tasks: {
      metric: 'overdue_tasks',
      scope: 'open',
      dateField: 'due_date',
      timezone: 'Asia/Ho_Chi_Minh',
      status: tasksStatus,
      unit: 'task',
      count: overdueTasksCount,
      errorMessage: tasksError || undefined,
      asOf,
      snapshotId,
      detailPath: '/checklist-ghi-chu?overdue=1',
    },
    sync_errors: {
      metric: 'sync_errors',
      scope: 'open',
      dateField: null,
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'ready',
      unit: 'source',
      count: syncErrors.length,
      asOf,
      snapshotId,
      detailPath: '/he-thong/nguon-dong-bo',
    },
    meta: {
      distinctOpenOrderCount: openOrderSet.size,
      overlapOrderCount: Math.max(0, rawQueueSum - openOrderSet.size),
    },
  };

  return {
    meta: {
      period,
      from: from || null,
      to: to || null,
      today,
      asOf,
      snapshotId,
      timezone: 'Asia/Ho_Chi_Minh',
    },
    openQueues,
    kpis: {
      totalRevenue: paidRevenue,
      paidRevenue,
      bookedRevenue,
      expectedRevenue,
      confirmedRevenue,
      refundedTotal,
      receivableTransfer: sumAmount(verifyTransferOrders),
      receivableCod: sumAmount(codUnsettledOrders),
      receivableTotal: sumAmount(verifyTransferOrders) + sumAmount(codUnsettledOrders),
      grossProfit,
      grossProfitCoverage: {
        matchedQty: matchedCostQty,
        totalSoldQty,
        missingCostQty: Math.max(0, totalSoldQty - matchedCostQty),
      },
      avgOrderValue,
      totalOrders: periodOrders.length,
      activeOrders: activeOrdersCount,
      cancelledCount,
      pendingPaymentCount: verifyTransferOrders.length,
      codUnsettledCount: codUnsettledOrders.length,
      missingTrackingCount: missingTrackingOrders.length,
      lowStockVariantsCount: lowStockSkuCount + outStockSkuCount + negativeStockSkuCount,
      unknownStockProductCount,
      lowStockThreshold: threshold,
      overdueTasksCount,
      syncErrorCount: syncErrors.length,
      totalProducts: products.length,
      totalStock,
      inventoryValue: retailInventoryValue,
      retailInventoryValue,
      costInventoryValue,
      missingCostSkuCount,
      customersCount,
      notesPending: tasksPending,
      notesTotal: tasksPending !== null ? notesTotal + tasksPending : null,
    },
    revenueByDate: Object.values(dateMap).sort((a, b) => a.date.localeCompare(b.date)),
    orderStatusBreakdown: Object.entries(statusMap).map(([status, count]) => ({ status, count })),
    provinceBreakdown: Object.entries(provinceMap)
      .map(([province, count]) => ({ province, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    topProducts,
    recentOrders: periodOrders.slice(0, 6),
    sheetSources: sources,
  };
}
