// GET /api/demand-sheet?date=&roId=&type=CLIENTWISE&branchId=
const { loadDemandDatasets, buildServerDemandCenters } = require('./_demandSheetEngine');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  try {
    const query = req.query || {};
    const demandDate = String(query.date || new Date().toISOString().slice(0, 10)).trim();
    const roId = query.roId ? String(query.roId).trim() : 'all';
    const demandType = String(query.type || '').trim().toUpperCase();
    const branchId = String(query.branchId || req.headers['x-user-branch-id'] || '').trim();
    const role = String(query.role || req.headers['x-user-role'] || '').trim();
    const actorId = String(query.actorId || query.staffId || req.headers['x-user-id'] || '').trim();
    const actorName = String(query.actorName || query.staffName || req.headers['x-user-name'] || '').trim();
    const onlyMatchingDay = String(query.onlyMatchingDay || 'true').toLowerCase() !== 'false';

    if (!demandType) {
      return res.status(400).json({ ok: false, error: 'Demand Type is required.' });
    }

    if (demandType === 'CENTERWISE' || demandType === 'GROUPWISE') {
      const datasets = await loadDemandDatasets();
      const computed = buildServerDemandCenters({
        demandDate,
        roId,
        branchId,
        role,
        actorId,
        actorName,
        onlyMatchingDay,
        ...datasets,
      });
      return res.status(200).json({
        ok: true,
        date: demandDate,
        type: demandType,
        placeholder: true,
        meetingDay: computed.meetingDay,
        centers: [],
        grandTotals: {
          clientCount: 0,
          loanAmount: 0,
          outstandingAmount: 0,
          arrearAmount: 0,
          currentDemand: 0,
          totalDemand: 0,
        },
      });
    }

    const datasets = await loadDemandDatasets();
    const computed = buildServerDemandCenters({
      demandDate,
      roId,
      branchId,
      role,
      actorId,
      actorName,
      onlyMatchingDay,
      ...datasets,
    });

    return res.status(200).json({
      ok: true,
      date: demandDate,
      type: demandType,
      meetingDay: computed.meetingDay,
      centers: computed.centers,
      grandTotals: computed.grandTotals,
    });
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    return res.status(status).json({
      ok: false,
      error: (err && err.message) || 'Failed to load demand sheet centers.',
    });
  }
};
