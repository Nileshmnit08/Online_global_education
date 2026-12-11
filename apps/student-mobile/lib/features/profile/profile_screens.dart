import 'package:flutter/material.dart';

class UnifiedProfileScreen extends StatelessWidget {
  final String fullName;
  final String email;
  final int completionPercentage;
  final List<String> roles;
  final String activeRole;
  final ValueChanged<String> onSwitchRole;

  const UnifiedProfileScreen({
    super.key,
    required this.fullName,
    required this.email,
    required this.completionPercentage,
    required this.roles,
    required this.activeRole,
    required this.onSwitchRole,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Profile')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(fullName, style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 4),
                  Text(email, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: 12),
                  Text('Profile Completion: $completionPercentage%'),
                  const SizedBox(height: 6),
                  LinearProgressIndicator(value: completionPercentage / 100),
                ],
              ),
            ),
          ),
          if (roles.length > 1) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: activeRole,
              decoration: const InputDecoration(
                labelText: 'Active Role Profile',
                border: OutlineInputBorder(),
              ),
              items: roles
                  .map((r) => DropdownMenuItem(value: r, child: Text(r)))
                  .toList(),
              onChanged: (v) {
                if (v != null) onSwitchRole(v);
              },
            ),
          ],
        ],
      ),
    );
  }
}
