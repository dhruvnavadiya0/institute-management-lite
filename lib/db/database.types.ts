
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "attendance": {
                  Row: {
                    "attendance_date": string,"created_at": string,"enrollment_id": string,"id": string,"marked_by": string,"status": Database["public"]['Enums']["attendance_status"],"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendance_date": string,"created_at"?: string,"enrollment_id": string,"id"?: string,"marked_by": string,"status": Database["public"]['Enums']["attendance_status"],"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "attendance_date"?: string,"created_at"?: string,"enrollment_id"?: string,"id"?: string,"marked_by"?: string,"status"?: Database["public"]['Enums']["attendance_status"],"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_attendance_enrollment"
      columns: ["workspace_id","enrollment_id"]
isOneToOne: false
      referencedRelation: "enrollments"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"actor_user_id": string,"entity_id": string,"entity_type": string,"id": string,"metadata": NonNullable<Json>,"occurred_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_user_id": string,"entity_id": string,"entity_type": string,"id"?: string,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "action"?: string,"actor_user_id"?: string,"entity_id"?: string,"entity_type"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_events_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"batches": {
                  Row: {
                    "active": boolean,"course_id": string,"created_at": string,"fee_paise": number,"id": string,"name": string,"schedule_text": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"course_id": string,"created_at"?: string,"fee_paise": number,"id"?: string,"name": string,"schedule_text"?: string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "active"?: boolean,"course_id"?: string,"created_at"?: string,"fee_paise"?: number,"id"?: string,"name"?: string,"schedule_text"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "batches_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_batches_course"
      columns: ["workspace_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"courses": {
                  Row: {
                    "active": boolean,"created_at": string,"description": string,"id": string,"name": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"name": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"name"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"enquiries": {
                  Row: {
                    "contact": string,"converted_student_id": string | null,"created_at": string,"full_name": string,"id": string,"interested_course_id": string | null,"notes": string,"source": string,"status": Database["public"]['Enums']["enquiry_status"],"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact": string,"converted_student_id"?: string | null,"created_at"?: string,"full_name": string,"id"?: string,"interested_course_id"?: string | null,"notes"?: string,"source"?: string,"status"?: Database["public"]['Enums']["enquiry_status"],"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "contact"?: string,"converted_student_id"?: string | null,"created_at"?: string,"full_name"?: string,"id"?: string,"interested_course_id"?: string | null,"notes"?: string,"source"?: string,"status"?: Database["public"]['Enums']["enquiry_status"],"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "enquiries_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_enquiries_converted_student"
      columns: ["workspace_id","converted_student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "fk_enquiries_course"
      columns: ["workspace_id","interested_course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"enrollments": {
                  Row: {
                    "batch_id": string,"created_at": string,"id": string,"joined_on": string,"left_on": string | null,"status": Database["public"]['Enums']["enrollment_status"],"student_id": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"created_at"?: string,"id"?: string,"joined_on"?: string,"left_on"?: string | null,"status"?: Database["public"]['Enums']["enrollment_status"],"student_id": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "batch_id"?: string,"created_at"?: string,"id"?: string,"joined_on"?: string,"left_on"?: string | null,"status"?: Database["public"]['Enums']["enrollment_status"],"student_id"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "enrollments_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_enrollments_batch"
      columns: ["workspace_id","batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "fk_enrollments_student"
      columns: ["workspace_id","student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"fee_obligations": {
                  Row: {
                    "amount_paise": number,"created_at": string,"due_date": string,"enrollment_id": string,"id": string,"label": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"due_date": string,"enrollment_id": string,"id"?: string,"label": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"due_date"?: string,"enrollment_id"?: string,"id"?: string,"label"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fee_obligations_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_fee_obligations_enrollment"
      columns: ["workspace_id","enrollment_id"]
isOneToOne: false
      referencedRelation: "enrollments"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"created_at": string,"id": string,"idempotency_key": string,"method": Database["public"]['Enums']["payment_method"],"obligation_id": string,"paid_at": string,"recorded_by": string,"reference": string,"status": Database["public"]['Enums']["payment_status"],"updated_at": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"id"?: string,"idempotency_key": string,"method": Database["public"]['Enums']["payment_method"],"obligation_id": string,"paid_at"?: string,"recorded_by": string,"reference": string,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"id"?: string,"idempotency_key"?: string,"method"?: Database["public"]['Enums']["payment_method"],"obligation_id"?: string,"paid_at"?: string,"recorded_by"?: string,"reference"?: string,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fk_payments_obligation"
      columns: ["workspace_id","obligation_id"]
isOneToOne: false
      referencedRelation: "fee_obligations"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "fk_payments_obligation"
      columns: ["workspace_id","obligation_id"]
isOneToOne: false
      referencedRelation: "v_fee_balances"
      referencedColumns: ["workspace_id","obligation_id"]
    },{
      foreignKeyName: "payments_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"students": {
                  Row: {
                    "active": boolean,"admission_no": string,"admitted_on": string,"contact": string,"created_at": string,"full_name": string,"guardian_contact": string | null,"guardian_name": string | null,"id": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"admission_no": string,"admitted_on"?: string,"contact": string,"created_at"?: string,"full_name": string,"guardian_contact"?: string | null,"guardian_name"?: string | null,"id"?: string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "active"?: boolean,"admission_no"?: string,"admitted_on"?: string,"contact"?: string,"created_at"?: string,"full_name"?: string,"guardian_contact"?: string | null,"guardian_name"?: string | null,"id"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "students_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"role": Database["public"]['Enums']["workspace_role"],"updated_at": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role": Database["public"]['Enums']["workspace_role"],"updated_at"?: string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: Database["public"]['Enums']["workspace_role"],"updated_at"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "v_fee_balances": {
                  Row: {
                    "amount_paise": number,"batch_id": string,"due_date": string,"enrollment_id": string,"label": string,"obligation_id": string,"outstanding_paise": number | null,"overdue": boolean | null,"payment_status": string | null,"posted_paid_paise": number,"student_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "fee_obligations_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fk_fee_obligations_enrollment"
      columns: ["workspace_id","enrollment_id"]
isOneToOne: false
      referencedRelation: "enrollments"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                }
          }
          Functions: {
            "admit_student":
{ Args: { "p_admission_no": string,"p_admitted_on"?: string,"p_batch_id": string,"p_contact": string,"p_due_date"?: string,"p_enquiry_id"?: string,"p_fee_label"?: string,"p_fee_paise"?: number,"p_full_name": string,"p_guardian_contact"?: string,"p_guardian_name"?: string,"p_workspace_id": string }; Returns: Json
                           },
"current_institute_date":
{ Args: { "p_workspace_id"?: string }; Returns: string
                           },
"get_dashboard_metrics":
{ Args: { "p_workspace_id": string }; Returns: Json
                           },
"has_workspace_role":
{ Args: { "p_roles": (Database["public"]['Enums']["workspace_role"])[],"p_workspace_id": string }; Returns: boolean
                           },
"is_workspace_member":
{ Args: { "p_workspace_id": string }; Returns: boolean
                           },
"record_payment":
{ Args: { "p_amount_paise": number,"p_idempotency_key": string,"p_method": Database["public"]['Enums']["payment_method"],"p_obligation_id": string,"p_paid_at"?: string,"p_reference": string,"p_workspace_id": string }; Returns: Json
                           },
"save_attendance":
{ Args: { "p_attendance_date": string,"p_batch_id": string,"p_records": Json,"p_workspace_id": string }; Returns: Json
                           },
"void_payment":
{ Args: { "p_payment_id": string,"p_reason": string,"p_workspace_id": string }; Returns: Json
                           }
          }
          Enums: {
            "attendance_status": "present"|"absent"|"late"|"leave","enquiry_status": "new"|"contacted"|"interested"|"converted"|"lost","enrollment_status": "active"|"completed"|"withdrawn","payment_method": "cash"|"upi"|"bank_transfer"|"card"|"other","payment_status": "posted"|"voided","workspace_role": "admin"|"staff"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "attendance_status": ["present", "absent", "late", "leave"],"enquiry_status": ["new", "contacted", "interested", "converted", "lost"],"enrollment_status": ["active", "completed", "withdrawn"],"payment_method": ["cash", "upi", "bank_transfer", "card", "other"],"payment_status": ["posted", "voided"],"workspace_role": ["admin", "staff"]
          }
        }
} as const
