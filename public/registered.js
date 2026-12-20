// Tell Moodle that the registration is complete, so that it closes this window.
(window.opener || window.parent).postMessage({ subject: 'org.imsglobal.lti.close' }, '*');
