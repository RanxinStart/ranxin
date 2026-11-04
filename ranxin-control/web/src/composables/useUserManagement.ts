import { computed, onMounted, ref } from "vue";
import { changeUserPassword, createUser, deleteUser, getUsers, updateUser } from "@/api";
import { currentUser } from "@/auth";
import type { UserDto } from "@/types/auth";

export function useUserManagement() {
  /** 用户列表项 */

  /** 角色定义 */
  const ROLE_OPTIONS = [
    { value: "super_admin", label: "超级管理员" },
    { value: "admin", label: "管理员" },
    { value: "viewer", label: "只读用户" },
  ];

  /** 弹窗模式 */
  type DialogMode = "create" | "edit" | "password" | "delete";

  /** 弹窗状态 */
  interface DialogState {
    mode: DialogMode | null;
    target: UserDto | null;
  }

  const users = ref<UserDto[]>([]);

  const loading = ref(false);

  const error = ref("");

  const dialog = ref<DialogState>({ mode: null, target: null });

  /** 创建/编辑/改密表单 */
  const form = ref({
    username: "",
    password: "",
    role: "viewer",
    is_active: true,
  });

  const submitting = ref(false);

  const dialogError = ref("");

  /** 角色中文标签 */
  function roleLabel(role: string) {
    return ROLE_OPTIONS.find((r) => r.value === role)?.label || role;
  }

  /** 角色标签样式 */
  function roleClass(role: string) {
    switch (role) {
      case "super_admin":
        return "text-rx-primary bg-rx-primary/10 border-rx-primary/20";
      case "admin":
        return "text-rx-success bg-rx-success/10 border-rx-success/20";
      case "viewer":
        return "text-rx-muted bg-rx-muted/10 border-rx-muted/20";
      default:
        return "text-rx-text bg-white/5 border-rx-border";
    }
  }

  /** 当前登录用户是否为目标用户（禁止删除自己） */
  function isSelf(u: UserDto) {
    return currentUser.value?.user_id === u.id;
  }

  /** 弹窗标题 */
  const dialogTitle = computed(() => {
    switch (dialog.value.mode) {
      case "create":
        return "新建用户";
      case "edit":
        return "编辑用户";
      case "password":
        return "修改密码";
      case "delete":
        return "删除用户";
      default:
        return "";
    }
  });

  async function loadUsers() {
    loading.value = true;
    error.value = "";
    try {
      const res = await getUsers();
      users.value = res.data;
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      loading.value = false;
    }
  }

  /** 打开创建弹窗 */
  function openCreate() {
    dialog.value.mode = "create";
    dialog.value.target = null;
    form.value.username = "";
    form.value.password = "";
    form.value.role = "viewer";
    form.value.is_active = true;
    dialogError.value = "";
  }

  /** 打开编辑弹窗 */
  function openEdit(u: UserDto) {
    dialog.value.mode = "edit";
    dialog.value.target = u;
    form.value.username = u.username;
    form.value.role = u.role;
    form.value.is_active = u.is_active;
    dialogError.value = "";
  }

  /** 打开改密弹窗 */
  function openPassword(u: UserDto) {
    dialog.value.mode = "password";
    dialog.value.target = u;
    form.value.password = "";
    dialogError.value = "";
  }

  /** 打开删除确认弹窗 */
  function openDelete(u: UserDto) {
    dialog.value.mode = "delete";
    dialog.value.target = u;
    dialogError.value = "";
  }

  function closeDialog() {
    dialog.value.mode = null;
    dialog.value.target = null;
    form.value.password = "";
    dialogError.value = "";
  }

  /** 提交弹窗 */
  async function submitDialog() {
    if (!dialog.value.mode || submitting.value) return;
    submitting.value = true;
    dialogError.value = "";
    try {
      switch (dialog.value.mode) {
        case "create":
          await createUser(form.value.username.trim(), form.value.password, form.value.role);
          break;
        case "edit":
          if (!dialog.value.target) break;
          await updateUser(dialog.value.target.id, {
            username: form.value.username.trim(),
            role: form.value.role,
            is_active: form.value.is_active,
          });
          break;
        case "password":
          if (!dialog.value.target) break;
          await changeUserPassword(dialog.value.target.id, form.value.password);
          break;
        case "delete":
          if (!dialog.value.target) break;
          await deleteUser(dialog.value.target.id);
          break;
      }
      closeDialog();
      await loadUsers();
    } catch (e) {
      dialogError.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      submitting.value = false;
    }
  }

  onMounted(loadUsers);
  return {
    ROLE_OPTIONS,
    dialog,
    form,
    submitting,
    dialogError,
    dialogTitle,
    closeDialog,
    submitDialog,
    users,
    loading,
    error,
    roleLabel,
    roleClass,
    isSelf,
    loadUsers,
    openCreate,
    openEdit,
    openPassword,
    openDelete,
  };
}
