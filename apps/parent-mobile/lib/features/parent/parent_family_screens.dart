import 'package:flutter/material.dart';

class ParentChildSummary {
  final String relationshipId;
  final String studentId;
  final String studentName;
  final String relationshipType;
  final String accessStatus;
  final List<String> grantedPermissions;

  const ParentChildSummary({
    required this.relationshipId,
    required this.studentId,
    required this.studentName,
    required this.relationshipType,
    required this.accessStatus,
    required this.grantedPermissions,
  });
}

/// Screen 1 — Parent Onboarding
class ParentOnboardingScreen extends StatefulWidget {
  final Future<void> Function(String preferredLanguage, String timezone) onSave;

  const ParentOnboardingScreen({super.key, required this.onSave});

  @override
  State<ParentOnboardingScreen> createState() => _ParentOnboardingScreenState();
}

class _ParentOnboardingScreenState extends State<ParentOnboardingScreen> {
  String _language = 'en';
  String _timezone = 'Asia/Kolkata';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Parent Onboarding')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DropdownButtonFormField<String>(
            value: _language,
            decoration: const InputDecoration(labelText: 'Preferred Language'),
            items: const [
              DropdownMenuItem(value: 'en', child: Text('English')),
              DropdownMenuItem(value: 'hi', child: Text('Hindi')),
            ],
            onChanged: (v) => setState(() => _language = v ?? 'en'),
          ),
          const SizedBox(height: 16),
          TextFormField(
            initialValue: _timezone,
            decoration: const InputDecoration(labelText: 'Timezone'),
            onChanged: (v) => _timezone = v,
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => widget.onSave(_language, _timezone),
            child: const Text('Save Parent Profile'),
          ),
        ],
      ),
    );
  }
}

/// Screen 2 — Family Dashboard
class FamilyDashboardScreen extends StatelessWidget {
  final List<ParentChildSummary> children;
  final ValueChanged<ParentChildSummary> onSelectChild;
  final VoidCallback onAddChild;

  const FamilyDashboardScreen({
    super.key,
    required this.children,
    required this.onSelectChild,
    required this.onAddChild,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Family Dashboard'),
        actions: [
          IconButton(
            icon: const Icon(Icons.person_add_alt_1),
            onPressed: onAddChild,
            tooltip: 'Add Child',
          ),
        ],
      ),
      body: children.isEmpty
          ? Center(
              child: FilledButton.icon(
                onPressed: onAddChild,
                icon: const Icon(Icons.add),
                label: const Text('Add Child'),
              ),
            )
          : ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: children.length,
              itemBuilder: (context, index) {
                final child = children[index];
                return Card(
                  child: ListTile(
                    title: Text(child.studentName),
                    subtitle: Text('${child.relationshipType} · ${child.accessStatus}'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => onSelectChild(child),
                  ),
                );
              },
            ),
    );
  }
}

/// Screen 3 — Child Dashboard
class ChildDashboardScreen extends StatelessWidget {
  final ParentChildSummary child;
  final List<String> enrolments;
  final bool hasFinancialAccess;

  const ChildDashboardScreen({
    super.key,
    required this.child,
    required this.enrolments,
    required this.hasFinancialAccess,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(child.studentName)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: const Text('Academic Enrolments'),
              subtitle: Text(enrolments.isEmpty ? 'No active enrolments' : enrolments.join(', ')),
            ),
          ),
          const Card(
            child: ListTile(
              title: Text('Attendance & Progress'),
              subtitle: Text('Available once attendance and learning modules integrate'),
            ),
          ),
          Card(
            child: ListTile(
              title: const Text('Financial Information'),
              subtitle: Text(
                hasFinancialAccess
                    ? 'Financial module pending integration'
                    : 'Restricted — VIEW_FEES permission not granted',
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Screen 4 — Family Management
class FamilyManagementScreen extends StatelessWidget {
  final List<ParentChildSummary> relationships;
  final VoidCallback onInviteGuardian;

  const FamilyManagementScreen({
    super.key,
    required this.relationships,
    required this.onInviteGuardian,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Family Management')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ...relationships.map(
            (r) => Card(
              child: ListTile(
                title: Text(r.studentName),
                subtitle: Text('Permissions: ${r.grantedPermissions.join(', ')}'),
                trailing: Chip(label: Text(r.accessStatus)),
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: onInviteGuardian,
            child: const Text('Send Linking Invitation'),
          ),
        ],
      ),
    );
  }
}

/// Screen 5 — Consent & Privacy
class ConsentAndPrivacyScreen extends StatelessWidget {
  final String studentId;
  final VoidCallback onWithdrawConsent;
  final VoidCallback onRevokeRelationship;

  const ConsentAndPrivacyScreen({
    super.key,
    required this.studentId,
    required this.onWithdrawConsent,
    required this.onRevokeRelationship,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: const AppBar(title: Text('Consent & Privacy')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Manage consent and guardian access for student $studentId'),
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: onWithdrawConsent,
              child: const Text('Withdraw Consent'),
            ),
            const SizedBox(height: 12),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: Colors.red),
              onPressed: onRevokeRelationship,
              child: const Text('Revoke Relationship'),
            ),
          ],
        ),
      ),
    );
  }
}
