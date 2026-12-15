// GET /api/demand-sheet/:centerId?date=&roId=&branchId=
const { loadDemandDatasets, buildServerDemandCenters } = require('../_demandSheetEngine');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  try {
    const query = req.query || {};
    const urlPath = String(req.url || '').split('?')[0];
    const pathSegment = urlPath.split('/').filter(Boolean).pop() || '';
    const rawCenterId = query.centerId || (pathSegment && pathSegment !== 'demand-sheet' ? pathSegment : '');
    const centerId = decodeURIComponent(String(rawCenterId || '').trim());
    const demandDate = String(query.date || new Date().toISOString().slice(0, 10)).trim();
    const roId = query.roId ? String(query.roId).trim() : 'all';
    const branchId = String(query.branchId || req.headers['x-user-branch-id'] || '').trim();
    const role = String(query.role || req.headers['x-user-role'] || '').trim();
    const actorId = String(query.actorId || query.staffId || req.headers['x-user-id'] || '').trim();
    const actorName = String(query.actorName || query.staffName || req.headers['x-user-name'] || '').trim();

    if (!centerId) {
      return res.status(400).json({ ok: false, error: 'Center ID is required.' });
    }

    const datasets = await loadDemandDatasets();
    const computed = buildServerDemandCenters({
      demandDate,
      roId,
      branchId,
      role,
      actorId,
      actorName,
      onlyMatchingDay: false,
      ...datasets,
    });

    const targetCenter = computed.centers.find(
      (c) =>
        String(c.id).trim().toLowerCase() === centerId.toLowerCase() ||
        String(c.groupCode).trim().toLowerCase() === centerId.toLowerCase()
    );

    if (!targetCenter) {
      return res.status(404).json({
        ok: false,
        error: 'Center not found or unauthorized for the active RO / Branch.',
      });
    }

    return res.status(200).json({
      ok: true,
      date: demandDate,
      meetingDay: computed.meetingDay,
      center: targetCenter,
      clients: targetCenter.clients,
      totals: targetCenter.totals,
    });
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    return res.status(status).json({
      ok: false,
      error: (err && err.message) || 'Failed to compute client demand sheet.',
    });
  }
};
