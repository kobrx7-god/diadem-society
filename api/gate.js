const RC = require('../lib/recaptcha');
module.exports = (req, res) => RC.entry(req, res);
