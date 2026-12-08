const {configured, authed, send} = require('./_lib');
module.exports = (req, res) => send(res, 200, {configured: configured(), authed: configured() && authed(req)});
